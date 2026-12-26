import assert from 'node:assert/strict';
import * as XLSX from 'xlsx';

// Polyfill minimal browser storage globals for firestoreService import in Node
const memoryStorage = new Map<string, string>();
(globalThis as any).window = globalThis;
(globalThis as any).CustomEvent = class CustomEvent<T = any> {
  type: string;
  detail?: T;
  constructor(type: string, init?: { detail?: T }) {
    this.type = type;
    this.detail = init?.detail;
  }
};
(globalThis as any).dispatchEvent = () => true;
(globalThis as any).localStorage = {
  getItem: (k: string) => memoryStorage.get(k) ?? null,
  setItem: (k: string, v: string) => {
    memoryStorage.set(k, String(v));
  },
  removeItem: (k: string) => {
    memoryStorage.delete(k);
  },
  clear: () => memoryStorage.clear(),
  key: (i: number) => Array.from(memoryStorage.keys())[i] ?? null,
  get length() {
    return memoryStorage.size;
  }
};

import {
  generateSequentialReportNumber,
  getChronologicalDocNumber,
  parseExistingDocNumber
} from '../src/utils/reportNumberGenerator';
import {
  auditWhrCompletenessAndConsistency,
  auditWorCompletenessAndConsistency,
  auditWsrCompletenessAndConsistency,
  computeReportRevisionDiff,
  evaluateWhrRiskAssessment
} from '../src/utils/integratedReportValidators';
import { buildFormalRevisionFields } from '../src/services/firestoreService';
import {
  buildOccurrenceDocxBytes,
  buildPatrolDocxBytes,
  buildStrikeDocxBytes
} from '../src/utils/docxExport';
import {
  buildSingleOccurrenceWorkbook,
  buildSinglePatrolWorkbook,
  buildSingleStrikeWorkbook
} from '../src/utils/excelExport';
import { buildPngSummaryDescriptor } from '../src/utils/pngSummaryExport';
import { sanitizeCorporateText } from '../src/utils/corporateTextRules';
import {
  buildHabitatAttractantPoints,
  buildWorObservationMapPoints
} from '../src/utils/hotspotMapUtils';
import type { OccurrenceReport, PatrolReport, WildlifeStrikeReport } from '../src/types';

const FORBIDDEN_OUTPUT_REGEX = /kp\s*326|kp326|\bairside\b|sisi\s*udara|2\.026|strike\s*cost|biaya\s*strike/i;

function makeSamplePatrol(overrides: Partial<PatrolReport> = {}): PatrolReport {
  return {
    id: 'wor-1',
    reportNumber: 'WHU/WOR/2026/12/0001',
    createdAt: '2026-12-18T08:00:00.000Z',
    hariTanggal: '2026-12-18',
    waktuPatroli: '08:00 - 10:00',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: ['NURJAYA', 'M. AGUS SYAFII'],
    rutePatroli: 'Perimeter Selatan & RWY 07R/25L',
    gridLocation: 'C8',
    coordinates: {
      latitude: -6.1352,
      longitude: 106.6541,
      distanceFromArpKm: 1.5,
      isWithinOperationalRadius: true,
      maxRadiusAllowedKm: 13
    },
    cuaca: 'Cerah',
    suhu: '31°C',
    visibilitas: '10 km',
    kondisiVegetasi: 'Rumput pendek terawat',
    kondisiDrainase: 'Genangan air tertahan di saluran barat',
    potensiAttractant: 'Genangan air hujan menarik kuntul',
    areaPerhatian: 'Saluran Drainase Barat RWY 07R',
    zoneFindings: [
      { id: 'zf-1', zoneId: 1, speciesId: 'blekok-sawah', speciesNama: 'Blekok Sawah', count: 6, behavior: 'foraging' },
      { id: 'zf-2', zoneId: 1, speciesId: 'kuntul-kecil', speciesNama: 'Kuntul Kecil', count: 4, behavior: 'perching' }
    ],
    temuanSatwa: [
      { id: 'ts-1', spesies: 'Blekok Sawah', jumlah: 6, keterangan: 'Zona 1 - Mencari makan' },
      { id: 'ts-2', spesies: 'Kuntul Kecil', jumlah: 4, keterangan: 'Zona 1 - Bertengger' }
    ],
    totalPopulasiTeramati: 10,
    habitatManagement: 'Pemantauan rutin & pemangkasan rumput',
    nonLethal: {
      mobileDispersal: 'Patroli roda 4',
      auditoryDeterrent: 'Sirine',
      visualDeterrent: 'Flashing light',
      monitoringFlyway: 'Koridor Selatan'
    },
    selectiveLethal: {
      items: [],
      totalLethal: 0
    },
    evaluasiKeamanan: 'Terkendali',
    situasiOperasional: 'Normal dengan pemantauan drainase barat.',
    kesimpulan: ['Populasi terpantau dan dihalau menjauh dari strip runway.'],
    mitigasi: ['Normalisasi drainase barat'],
    ...overrides
  } as PatrolReport;
}

function makeSampleOccurrence(overrides: Partial<OccurrenceReport> = {}): OccurrenceReport {
  return {
    id: 'whr-1',
    reportNumber: 'WHU/WHR/2026/12/0001',
    createdAt: '2026-12-18T09:15:00.000Z',
    hariTanggal: '2026-12-18',
    waktuKejadian: '09:10 WIB',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'NURJAYA',
    sumberInformasi: 'Patroli WHU & Menara ATC',
    linkedWorNumber: 'WHU/WOR/2026/12/0001',
    lokasi: 'Approach RWY 07R Strip Selatan',
    gridLocation: 'D9',
    coordinates: { latitude: -6.1361, longitude: 106.6585, distanceFromArpKm: 1.75 },
    runwayTaxiwayArea: 'RWY 07R/25L',
    jenisOccurrence: 'Flock Bird Activity',
    jenisSatwa: 'Blekok Sawah',
    jumlahSatwa: 12,
    kondisiSatwa: 'Hidup',
    perilakuSatwa: 'Terbang rendah melintas koridor approach',
    aktivitasPergerakan: 'Melintas timur ke barat',
    frekuensiKemunculan: 'Sering (3x dalam 7 hari)',
    durasiKeberadaan: '15 menit',
    cuaca: 'Cerah',
    suhu: '31°C',
    visibility: '10 km',
    kondisiRunwayTaxiway: 'Basah pascahujan',
    aktivitasPergerakanPesawat: 'Padat (kedatangan beruntun)',
    jenisPotensiHazard: 'Kawanan burung melintasi jalur approach RWY 07R',
    potensiDampakOperasi: 'Gangguan koridor approach RWY 07R',
    kronologi: 'Petugas patroli mendapati 12 ekor blekok sawah terbang rendah saat persiapan kedatangan.',
    tindakan: {
      deteksiMonitoring: 'Pemantauan visual koridor 07R',
      mobileDispersal: 'Patroli kendaraan menuju approach 07R',
      auditoryVisualDeterrent: 'Pengusiran akustik / sirine',
      koordinasi: 'Koordinasi ATC',
      tindakanLainnya: '-'
    },
    fotoVideoAda: false,
    keteranganDokumentasi: '-',
    hasilPenanganan: 'Kawanan menjauh ke luar pagar perimeter.',
    status: 'Dalam Monitoring',
    rekomendasiMitigasi: ['Pembersihan gulma saluran drainase dalam 24 jam'],
    hazardFactors: {
      birdWildlifeConcentration: '12 individu berkelompok',
      flightPathInteraction: 'Melintasi koridor final approach 07R',
      runwayTaxiwayExposure: 'Dekat threshold RWY 07R',
      habitatAttractants: 'Genangan air dan serangga pascahujan',
      feedingRoostingActivity: 'Mencari makan di tepi saluran',
      nestingActivity: 'Tidak ditemukan sarang aktif',
      seasonalEnvironmentalInfluence: 'Musim hujan awal Desember',
      drainageWasteVegetation: 'Saluran drainase berair & rumput 25 cm',
      controlFailureWeakness: 'Interval pemotongan rumput perlu dipercepat'
    },
    riskAssessment: {
      matrixConfigured: true,
      inherentLikelihood: 'C',
      inherentSeverity: 4,
      inherentScore: 16,
      inherentTier: 'High',
      existingControls: 'Patroli berkala dan pengusiran sirine WHU',
      mitigationEffectivenessVerified: true,
      mitigationEffectivenessEvidence: 'Observasi pasca-penghalauan: 0 individu bertahan selama 45 menit',
      residualLikelihood: 'D',
      residualSeverity: 3,
      residualScore: 9,
      residualTier: 'Medium'
    },
    operationalExposure: {
      runway: 'Ya',
      taxiway: 'Tidak',
      apron: 'Tidak',
      approachDeparturePath: 'Ya',
      runwayStrip: 'Ya',
      obstacleLimitationSurface: 'Tidak',
      birdMigrationPath: 'INSUFFICIENT DATA',
      aviationActivity: 'Ya'
    },
    mitigationPlan: [
      {
        id: 'mp-1',
        horizon: 'Immediate',
        action: 'Normalisasi genangan & penghalauan intensif sektor 07R',
        location: 'Drainase Selatan RWY 07R',
        pic: 'Unit WHU & Fasilitas Bandara',
        targetDate: '2026-12-19',
        kpi: 'Nihil kawanan di koridor approach',
        status: 'Berjalan'
      }
    ],
    monitoringPlan: 'Pemantauan 3 shift berturut-turut di Grid D9.',
    conclusionAndRecommendations: 'Hazard High terkendali menjadi Medium setelah pengendalian terverifikasi.',
    ...overrides
  };
}

function makeSampleStrike(overrides: Partial<WildlifeStrikeReport> = {}): WildlifeStrikeReport {
  return {
    id: 'wsr-1',
    reportNumber: 'WHU/WSR/2026/12/0001',
    createdAt: '2026-12-18T11:30:00.000Z',
    hariTanggal: '2026-12-18',
    waktuKejadian: '11:05 WIB',
    waktuPenerimaanLaporan: '11:12 WIB',
    waktuInvestigasi: '11:18 WIB',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'NURJAYA',
    flightNumber: 'GA-402',
    operatorAirline: 'Garuda Indonesia',
    aircraftType: 'B737-800',
    registration: 'PK-GMH',
    originAirport: 'WIII / CGK',
    destinationAirport: 'WADD / DPS',
    runwayTaxiway: 'RWY 07L',
    gridLocation: 'F6',
    coordinates: { latitude: -6.115, longitude: 106.6539, distanceFromArpKm: 1.3 },
    lokasi: 'Runway 07L Sektor Tengah',
    fasePenerbangan: 'Take-off roll',
    sumberLaporan: 'Pilot/Crew',
    kronologiStrike: 'Pilot melaporkan dugaan benturan burung pada radome saat take-off roll RWY 07L.',
    chronologyBySource: {
      initialReport: 'ATC menerima informasi dari kru GA-402 pukul 11:10 WIB.',
      pilot: 'Kru merasakan benturan ringan sesaat sebelum rotasi.',
      atc: 'Tower menginstruksikan runway inspection kepada WHU.',
      groundHandling: 'Koordinasi kedatangan tim teknik di apron.',
      engineering: 'Ditemukan noda organik ringan pada radome tanpa penyok struktural.',
      aircraftInspection: 'Radome dibersihkan dan dinyatakan layak terbang.',
      postEventAction: 'Runway sweep selesai pukul 11:28 WIB, bangkai dikumpulkan.'
    },
    jenisWildlife: 'Tekukur Biasa',
    jumlahWildlife: 1,
    kondisiWildlife: 'Carcass/Sisa',
    identifikasi: 'Teridentifikasi',
    wildlifeDetails: {
      scientificName: 'Spilopelia chinensis',
      certaintyStatus: 'Confirmed',
      identificationMethod: 'Morfologi bulu & paruh oleh Unit WHU',
      dnaAnalysisStatus: 'Tidak Diperlukan',
      sampleCondition: 'Utuh sebagian (sayap & bulu)'
    },
    dampakPenerbangan: 'Inspeksi Teknik (Runway Sweep 10 menit)',
    indikasiKerusakan: 'Tidak ada',
    damageStatus: 'No Damage',
    operationalImpactStatus: 'No Damage',
    bagianPesawatTerdampak: 'Nihil kerusakan struktural',
    damagedComponents: {},
    engineeringInspectionRef: 'ENG-WIII-2026-881',
    operationalDelayMinutes: 0,
    operationalCancelled: false,
    incidentClassification: 'Confirmed Wildlife Strike',
    evidenceRegister: [
      {
        id: 'ev-1',
        sampleNumber: 'EV-WSR-20261218-01',
        evidenceType: 'Bulu & Sisa Jaringan',
        collectionTime: '11:22 WIB',
        collectionLocation: 'RWY 07L Grid F6',
        collectorName: 'NURJAYA',
        storageCondition: 'Kantong sampel tersegel suhu dingin',
        handoverInfo: 'Dokumentasi internal arsip WHU',
        receivingLab: 'Arsip Biologis WHU CGK',
        examResult: 'Cocok Spilopelia chinensis'
      }
    ],
    investigationAnalysis: {
      speciesAnalysis: 'Tekukur sering mencari biji-bijian di bahu runway.',
      habitatAttractants: 'Rumput berbiji di tepi shoulder RWY 07L.',
      environmentalFactors: 'Cerah, angin 080/08 kt.',
      operationalFactors: 'Fase take-off roll kecepatan tinggi.',
      hazardRelationshipNote: 'Tidak ada laporan WHR aktif sebelumnya di Grid F6; tidak diasumsikan kausal langsung.',
      controlEffectiveness: 'Sweep runway berjalan < 15 menit.',
      rootCause: 'Ketersediaan pakan biji rumput di shoulder.'
    },
    capaActions: [
      {
        id: 'capa-1',
        actionType: 'Preventive',
        horizon: 'Short-Term',
        description: 'Pemangkasan rumput berbiji di bahu RWY 07L Grid F6',
        pic: 'Unit Pemeliharaan & WHU',
        targetDate: '2026-12-22',
        status: 'Belum Dimulai'
      }
    ],
    mitigasi: ['Pemangkasan rumput berbiji'],
    statusStrike: 'Final Report',
    rekomendasi: 'Lanjutkan pengawasan shoulder RWY 07L.',
    weatherCondition: 'Cerah',
    temperature: '31°C',
    visibility: '10 km',
    conclusionAndRecommendations: 'Confirmed Wildlife Strike tanpa kerusakan struktural pesawat.',
    ...overrides
  } as WildlifeStrikeReport;
}

async function main() {
  console.log('\n======================================================');
  console.log(' INTEGRATED WOR / WHR / WSR REPORTING SYSTEM TESTS ');
  console.log('======================================================\n');

  // 1. Sequential numbering
  const parsedWor = parseExistingDocNumber('WHU/WOR/2026/12/0004');
  assert.equal(parsedWor.isValid, true);
  assert.equal(parsedWor.prefix, 'WHU/WOR');
  assert.equal(parsedWor.year, 2026);
  assert.equal(parsedWor.month, '12');
  assert.equal(parsedWor.seq, 4);

  const nextWor = generateSequentialReportNumber(
    'WOR',
    [
      { reportNumber: 'WHU/PATROL/2026/12/0001', createdAt: '2026-12-01T08:00:00Z' },
      { reportNumber: 'WHU/WOR/2026/12/0002', createdAt: '2026-12-02T08:00:00Z' }
    ],
    '2026-12-18T08:00:00Z'
  );
  assert.equal(nextWor, 'WHU/WOR/2026/12/0003', 'WOR sequential number increments past legacy PATROL & WOR');

  const nextWhr = generateSequentialReportNumber(
    'WHR',
    [{ reportNumber: 'WHU/WHR/2026/12/0001', createdAt: '2026-12-05T08:00:00Z' }],
    '2026-12-18T09:00:00Z'
  );
  assert.equal(nextWhr, 'WHU/WHR/2026/12/0002', 'WHR sequential number increments monotonically');

  const nextWsr = generateSequentialReportNumber(
    'WSR',
    [{ reportNumber: 'WHU/STRIKE/2026/12/0001', createdAt: '2026-12-05T08:00:00Z' }],
    '2026-12-18T11:00:00Z'
  );
  assert.equal(nextWsr, 'WHU/WSR/2026/12/0002', 'WSR sequential number increments past legacy STRIKE');

  const chronoLegacy = getChronologicalDocNumber(
    { id: 'x2', reportNumber: 'WHU/OCC/2026/12/0002', createdAt: '2026-12-04T08:00:00Z' },
    [],
    'WHR'
  );
  assert.equal(chronoLegacy, 'WHU/WHR/2026/12/0002', 'Normalizes legacy WHU/OCC doc number to WHU/WHR');
  console.log('  ✓ Sequential numbering passed for WOR, WHR, WSR');

  // 2. WHR Matrix & Completeness
  const blockedDowngrade = evaluateWhrRiskAssessment({
    matrixConfigured: true,
    inherentLikelihood: 'C',
    inherentSeverity: 4,
    inherentScore: 16,
    inherentTier: 'High',
    existingControls: 'Sirine',
    mitigationEffectivenessVerified: false,
    mitigationEffectivenessEvidence: '',
    residualLikelihood: 'E',
    residualSeverity: 1,
    residualScore: 1,
    residualTier: 'Low'
  });
  assert.ok(blockedDowngrade.downgradeBlockedReason, 'Unverified residual downgrade must be blocked');
  assert.equal(blockedDowngrade.residualLikelihood, 'C');
  assert.equal(blockedDowngrade.residualSeverity, 4);
  assert.equal(blockedDowngrade.residualScore, blockedDowngrade.inherentScore);

  const allowedDowngrade = evaluateWhrRiskAssessment({
    matrixConfigured: true,
    inherentLikelihood: 'C',
    inherentSeverity: 4,
    inherentScore: 16,
    inherentTier: 'High',
    existingControls: 'Penghalauan aktif + pengeringan genangan saluran',
    mitigationEffectivenessVerified: true,
    mitigationEffectivenessEvidence: 'Observasi pasca-tindakan 0 individu dalam 60 menit',
    residualLikelihood: 'D',
    residualSeverity: 3,
    residualScore: 9,
    residualTier: 'Medium'
  });
  assert.equal(allowedDowngrade.downgradeBlockedReason, undefined);
  assert.equal(allowedDowngrade.residualLikelihood, 'D');
  assert.equal(allowedDowngrade.residualSeverity, 3);

  const unconfiguredMatrix = evaluateWhrRiskAssessment(
    { matrixConfigured: false, inherentLikelihood: 'C', inherentSeverity: 4, inherentScore: 16, inherentTier: 'High' },
    null
  );
  assert.equal(unconfiguredMatrix.matrixConfigured, false);
  assert.equal(unconfiguredMatrix.inherentTier, 'INSUFFICIENT DATA');

  const completeWhrAudit = auditWhrCompletenessAndConsistency(makeSampleOccurrence());
  assert.equal(completeWhrAudit.statusData, 'LENGKAP');
  assert.ok(
    completeWhrAudit.nonHazardObservationNote?.includes('tidak otomatis menjadi hazard'),
    'WHR audit includes Observation != Hazard distinction note'
  );

  const incompleteWhrAudit = auditWhrCompletenessAndConsistency(
    makeSampleOccurrence({
      jenisSatwa: '',
      mitigationPlan: [],
      rekomendasiMitigasi: [],
      riskAssessment: undefined
    })
  );
  assert.equal(incompleteWhrAudit.statusData, 'INSUFFICIENT DATA');
  assert.ok(incompleteWhrAudit.missingFields.length >= 3);
  console.log('  ✓ WHR Risk Matrix downgrade gate & completeness audit passed');

  // 3. WSR Audit & Chain of Custody
  const cleanWsrAudit = auditWsrCompletenessAndConsistency(makeSampleStrike());
  assert.equal(cleanWsrAudit.statusData, 'LENGKAP');
  assert.equal(cleanWsrAudit.inconsistencyWarnings.length, 0);

  const damageDiscrepancyAudit = auditWsrCompletenessAndConsistency(
    makeSampleStrike({
      damageStatus: 'No Damage',
      operationalImpactStatus: 'No Damage',
      damagedComponents: { radome: 'Penyok 2 cm di nose cone' }
    })
  );
  assert.ok(
    damageDiscrepancyAudit.inconsistencyWarnings.some((w) => w.includes('Status dampak tercatat "No Damage"')),
    'Flags discrepancy when No Damage is paired with damaged component description'
  );

  const carcassOnlyWsr = makeSampleStrike({
    chronologyBySource: { initialReport: 'Ditemukan bangkai di bahu runway.' },
    engineeringInspectionRef: '',
    operationalImpactStatus: 'Unknown',
    damageStatus: 'Damage Unknown',
    incidentClassification: 'Confirmed Wildlife Strike'
  });
  const carcassWarnAudit = auditWsrCompletenessAndConsistency(carcassOnlyWsr);
  assert.ok(
    carcassWarnAudit.inconsistencyWarnings.some((w) => w.includes('bangkai/bulu tidak otomatis membuktikan wildlife strike')),
    'Flags carcass without flight impact proof before confirming strike'
  );

  const badCocWsr = makeSampleStrike({
    waktuPenerimaanLaporan: '',
    evidenceRegister: [
      {
        id: 'ev-bad',
        sampleNumber: '',
        evidenceType: 'Bulu',
        collectionTime: '10:00',
        collectionLocation: '',
        collectorName: '',
        storageCondition: '-',
        handoverInfo: '-',
        receivingLab: '-',
        examResult: '-'
      }
    ]
  });
  const badCocAudit = auditWsrCompletenessAndConsistency(badCocWsr);
  assert.equal(badCocAudit.statusData, 'PENDING VERIFICATION');
  assert.ok(
    badCocAudit.inconsistencyWarnings.some((w) => w.includes('Chain of Custody')),
    'Flags incomplete Evidence Register Chain of Custody'
  );
  console.log('  ✓ WSR audit, carcass non-causality rule & Chain of Custody passed');

  // 4. WOR Consistency
  const worValid = auditWorCompletenessAndConsistency(makeSamplePatrol());
  assert.equal(worValid.statusData, 'LENGKAP');
  assert.equal(worValid.computedTotalPopulasi, 10);
  assert.equal(worValid.inconsistencyWarnings.length, 0);

  const worMismatch = auditWorCompletenessAndConsistency(
    makeSamplePatrol({ totalPopulasiTeramati: 25 })
  );
  assert.equal(worMismatch.computedTotalPopulasi, 10);
  assert.ok(
    worMismatch.inconsistencyWarnings.some((w) => w.includes('Ketidaksesuaian jumlah individu')),
    'Flags population mismatch without mutating stored totals'
  );
  console.log('  ✓ WOR deterministic population audit passed');

  // 5. Formal Revision History
  const prevOcc = makeSampleOccurrence({ lokasi: 'Perimeter KP 326 Selatan', jumlahSatwa: 12 });
  const nextOcc = makeSampleOccurrence({ lokasi: 'Strip Selatan RWY 07R', jumlahSatwa: 15 });
  const diffs = computeReportRevisionDiff(prevOcc, nextOcc, [
    { key: 'lokasi', label: 'Lokasi area airside' },
    { key: 'jumlahSatwa', label: 'Jumlah Satwa' }
  ]);
  assert.equal(diffs.length, 2);
  assert.equal(FORBIDDEN_OUTPUT_REGEX.test(diffs[0].label), false, 'Revision diff label is sanitized');

  const revFields = buildFormalRevisionFields({
    previousRevisionNumber: 1,
    previousHistory: [],
    reason: 'Koreksi jumlah individu setelah verifikasi foto lapangan',
    editorName: 'RACHMADITYA',
    editorEmail: 'rachmaditya@injourneyairports.id',
    editorRole: 'AirportAdmin',
    changes: diffs
  });
  assert.equal(revFields.revisionNumber, 2);
  assert.equal(revFields.revisionHistory.length, 1);
  assert.equal(revFields.revisionHistory[0].revisedBy, 'RACHMADITYA');
  assert.equal(revFields.revisionHistory[0].revisedByEmail, 'rachmaditya@injourneyairports.id');
  assert.equal(revFields.revisionHistory[0].revisedByRole, 'AirportAdmin');
  console.log('  ✓ Formal Revision History builder & diff audit passed');

  // 6. Exports (DOCX, Single Excel, PNG Descriptor, Sanitization)
  const sampleWor = makeSamplePatrol({ rutePatroli: 'Koridor KP 326 Airside Sisi Udara' });
  const sampleWhr = makeSampleOccurrence({ lokasi: 'Sisi Udara KP 326 Perimeter' });
  const sampleWsr = makeSampleStrike({ lokasi: 'Runway 07L Airside Safety' });

  const [worDocx, whrDocx, wsrDocx] = await Promise.all([
    buildPatrolDocxBytes(sampleWor, 'id'),
    buildOccurrenceDocxBytes(sampleWhr, 'id'),
    buildStrikeDocxBytes(sampleWsr, 'id')
  ]);
  for (const [label, bytes] of [
    ['WOR DOCX', worDocx],
    ['WHR DOCX', whrDocx],
    ['WSR DOCX', wsrDocx]
  ] as const) {
    assert.ok(bytes instanceof Uint8Array && bytes.byteLength > 2000, `${label} generates non-empty bytes`);
    assert.equal(bytes[0], 0x50, `${label} has ZIP header 'P'`);
    assert.equal(bytes[1], 0x4b, `${label} has ZIP header 'K'`);
  }

  for (const [label, wb] of [
    ['WOR Workbook', buildSinglePatrolWorkbook(sampleWor, 'id')],
    ['WHR Workbook', buildSingleOccurrenceWorkbook(sampleWhr, 'id')],
    ['WSR Workbook', buildSingleStrikeWorkbook(sampleWsr, 'id')]
  ] as const) {
    assert.ok(wb.SheetNames.length >= 1, `${label} has sheets`);
    for (const name of wb.SheetNames) {
      const sheetJson = JSON.stringify(XLSX.utils.sheet_to_json(wb.Sheets[name]));
      assert.equal(
        FORBIDDEN_OUTPUT_REGEX.test(sheetJson),
        false,
        `${label} sheet "${name}" contains zero forbidden terms or Strike Cost`
      );
    }
  }

  for (const [type, rep] of [
    ['patrol', sampleWor],
    ['occurrence', sampleWhr],
    ['strike', sampleWsr]
  ] as const) {
    const pngDesc = buildPngSummaryDescriptor(type, rep, 'id');
    const serialized = JSON.stringify(pngDesc);
    assert.equal(
      FORBIDDEN_OUTPUT_REGEX.test(serialized),
      false,
      `PNG Summary (${type}) contains zero forbidden terms or Strike Cost`
    );
  }

  const sanitized = sanitizeCorporateText('Laporan KP 326 CGK AIRSIDE Sisi Udara tahun 2.026');
  assert.equal(FORBIDDEN_OUTPUT_REGEX.test(sanitized), false, 'sanitizeCorporateText strips all forbidden strings');
  console.log('  ✓ DOCX, single-report XLSX, PNG summary & corporate text sanitization passed');

  // 7. Hotspot Map WOR & Habitat Attractant Layer Builders
  const neutralWor = makeSamplePatrol({
    id: 'wor-neutral',
    reportNumber: 'WHU/WOR/2026/12/0099',
    potensiAttractant: 'Nihil',
    areaPerhatian: 'Aman / Terkendali',
    kondisiDrainase: 'Lancar tidak ada genangan'
  });
  const worMapPoints = buildWorObservationMapPoints([sampleWor, neutralWor], []);
  assert.equal(worMapPoints.length, 2);
  assert.equal(worMapPoints[0].totalPopulasi, 10);

  const habitatPoints = buildHabitatAttractantPoints([sampleWor, neutralWor], [sampleWhr]);
  assert.equal(habitatPoints.length, 2, 'Excludes neutral Nihil WOR and includes WOR + WHR attractant points');
  assert.ok(habitatPoints.some((p) => p.sourceType === 'patrol' && p.sourceReportId === sampleWor.id));
  assert.ok(habitatPoints.some((p) => p.sourceType === 'occurrence' && p.sourceReportId === sampleWhr.id));
  console.log('  ✓ Hotspot Map WOR & Habitat Attractant layer builders passed');

  console.log('\n✓ ALL INTEGRATED REPORTING SYSTEM TESTS PASSED!\n');
}

main().catch((err) => {
  console.error('❌ integratedReportingSystem.test.ts failed:', err);
  process.exit(1);
});
