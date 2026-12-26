import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  CORPORATE_CLASSIFICATION_ID,
  DEFAULT_ACUAN_REGULASI,
  DEFAULT_KOP_NAMA_DIVISI,
  formatOfficialFooter,
  scanReportFreeTextForRestrictedTerms,
  setRuntimeAcuanRegulasi,
  setRuntimeKopNamaDivisi
} from '../src/utils/corporateTextRules';
import {
  buildExecutiveReportDataset,
  createDefaultExecutiveReportConfig
} from '../src/utils/executiveReportEngine';
import {
  buildArchiveStatsCorporatePdfDocument,
  buildMonthlyDraftCorporatePdfDocument,
  generateWildlifeExecutivePdfArtifact
} from '../src/utils/corporatePdfReport';
import {
  buildOccurrencePdfDocument,
  buildPatrolPDFDocument,
  buildStrikePdfDocument,
  buildVehiclePdfDocument
} from '../src/utils/pdfExport';
import { buildDailyActivityPdfDocument } from '../src/utils/dailyReportPdf';
import { buildDailySummaryPdfDocument } from '../src/utils/dailySummaryPdf';
import { buildWbwhiAnalyticsPdfDocument } from '../src/utils/wbwhiPdfExport';
import { generateMonthlyReportDraftJSON } from '../src/utils/monthlyReportDraftGenerator';
import {
  generateDetailedOccurrenceWhatsApp,
  generateDetailedPatrolWhatsApp,
  generateDetailedStrikeWhatsApp
} from '../src/utils/notificationService';
import {
  createBlankVehicleCheckReport,
  formatVehicleCheckWhatsApp
} from '../src/utils/vehicleCheckEngine';
import { computeWbwhiAnalyticsSummary } from '../src/utils/wbwhiAnalyticsEngine';
import {
  cloneDefaultDailyMasterConfig,
  createBlankDailyReport
} from '../src/config/defaultDailyMasterConfig';
import type {
  ManualMonthlyWSREntry,
  OccurrenceReport,
  PatrolReport,
  VehicleCheckReport,
  WildlifeStrikeReport
} from '../src/types';
import type { WeatherObservationRecord, WildlifeEventRecord } from '../src/types/wbwhi';
import { fmtDec, fmtInt, fmtPct, fmtYear } from '../src/utils/numberFormat';

const FORBIDDEN_OUTPUT_REGEX = /kp\s*326|kp326|\bairside\b|sisi\s*udara|2\.026/i;

async function extractPdfTextFromBytes(bytes: Uint8Array): Promise<string> {
  const loadingTask = getDocument({
    data: new Uint8Array(bytes),
    verbosity: 0
  });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    const strings = content.items
      .map((item) => ('str' in item ? item.str : ''))
      .filter(Boolean);
    pages.push(strings.join(' '));
  }
  await loadingTask.destroy();
  return pages.join('\n');
}

async function extractPdfTextFromJsPdf(doc: any): Promise<string> {
  const ab = doc.output('arraybuffer') as ArrayBuffer;
  return extractPdfTextFromBytes(new Uint8Array(ab));
}

function assertCleanOutput(label: string, text: string): void {
  const match = FORBIDDEN_OUTPUT_REGEX.exec(text);
  assert.equal(
    match,
    null,
    `[${label}] Output still contains restricted term: "${match?.[0]}"`
  );
}

function flattenJsonStrings(obj: unknown, prefix = ''): Array<{ path: string; value: string }> {
  const out: Array<{ path: string; value: string }> = [];
  if (typeof obj === 'string') {
    out.push({ path: prefix, value: obj });
  } else if (Array.isArray(obj)) {
    obj.forEach((v, idx) => out.push(...flattenJsonStrings(v, `${prefix}[${idx}]`)));
  } else if (obj && typeof obj === 'object') {
    for (const [k, v] of Object.entries(obj)) {
      out.push(...flattenJsonStrings(v, prefix ? `${prefix}.${k}` : k));
    }
  }
  return out;
}

function makeSamplePatrol(): PatrolReport {
  return {
    id: 'wor-audit-1',
    reportNumber: 'WHU/WOR/2026/12/0001',
    createdAt: '2026-12-10T08:15:00+07:00',
    hariTanggal: 'Kamis, 10 Desember 2026',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    kendaraanKode: 'BST 1',
    kendaraanPlat: 'B 9492 EBA',
    pod: ['Rio Wijayanto', 'Andi Pratama'],
    waktuPatroli: '08:00 - 09:30 WIB',
    durasi: '90 menit',
    cuaca: 'Cerah',
    suhu: '31 C',
    arahAngin: '080 deg',
    kecepatanAngin: '8 kt',
    visibilitas: '10 km',
    situasiOperasional: 'Area operasional aman dan terkendali',
    rutePatroli: 'Runway 07R/25L - Taxiway NC',
    gridLocation: 'C8',
    coordinates: {
      latitude: -6.1256,
      longitude: 106.6559,
      distanceFromArpKm: 0.85,
      isWithinOperationalRadius: true,
      maxRadiusAllowedKm: 13
    },
    zoneEntries: [{ zoneId: 1, status: 'ada_temuan' }],
    zoneFindings: [
      {
        id: 'zf-1',
        zoneId: 1,
        subAreaId: 'Z1-05',
        subAreaNama: 'Runway strip',
        speciesId: 'sp-kuntul',
        speciesNama: 'Kuntul Kerbau (Bubulcus ibis)',
        count: 14,
        behavior: 'mencari makan',
        note: 'Terpantau di runway strip sisi selatan'
      }
    ],
    temuanSatwa: [],
    totalPopulasiTeramati: 14,
    kondisiVegetasi: 'Terkendali 15-20 cm',
    kondisiDrainase: 'Lancar',
    potensiAttractant: 'Rendah',
    habitatManagement: 'Koordinasi pemotongan rumput rutin',
    areaPerhatian: 'Threshold 25L',
    nonLethal: {
      mobileDispersal: 'Penyisiran kendaraan BST 1',
      auditoryDeterrent: 'Sirine dispersi 2x',
      visualDeterrent: 'Nihil',
      monitoringFlyway: 'Pergerakan ke barat daya'
    },
    selectiveLethal: { items: [], totalLethal: 0 },
    kesimpulan: ['Populasi burung di sektor Runway 1 berhasil dihalau menjauh.'],
    mitigasi: ['Lanjutkan patroli rutin setiap 2 jam.']
  };
}

function makeSampleOccurrence(): OccurrenceReport {
  return {
    id: 'whr-audit-1',
    reportNumber: 'WHU/WHR/2026/12/0001',
    createdAt: '2026-12-10T10:20:00+07:00',
    hariTanggal: 'Kamis, 10 Desember 2026',
    waktuKejadian: '10:15',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'Rio Wijayanto',
    lokasi: 'Taxiway NP3 dekat Runway 2',
    runwayTaxiwayArea: 'RWY 07L/25R',
    gridLocation: 'D6',
    coordinates: {
      latitude: -6.12111,
      longitude: 106.65222,
      distanceFromArpKm: 1.42
    },
    jenisOccurrence: 'Kemunculan Kawanan Satwa',
    kronologi: 'Terpantau kawanan burung melintas di sekitar area runway strip utara.',
    jenisSatwa: 'Blekok Sawah (Ardeola speciosa)',
    jumlahSatwa: 9,
    kondisiSatwa: 'Hidup',
    aktivitasPergerakan: 'Terbang rendah melintas',
    cuaca: 'Cerah',
    suhu: '32 C',
    visibility: '10 km',
    kondisiRunwayTaxiway: 'Kering',
    aktivitasPergerakanPesawat: 'Tinggi',
    jenisPotensiHazard: 'Potensi Bird Strike',
    potensiDampakOperasi: 'Sedang',
    tindakan: {
      deteksiMonitoring: 'Pantauan visual & binokular',
      mobileDispersal: 'Patroli ke lokasi',
      auditoryVisualDeterrent: 'Acoustic scarer',
      koordinasi: 'Koordinasi ATC Tower',
      tindakanLainnya: '-'
    },
    hasilPenanganan: 'Kawanan menjauh dari area pergerakan',
    status: 'Selesai',
    rekomendasiMitigasi: ['Monitoring lanjutan 30 menit pasca kejadian'],
    fotoVideoAda: false,
    keteranganDokumentasi: 'Tervalidasi'
  };
}

function makeSampleStrike(): WildlifeStrikeReport {
  return {
    id: 'wsr-audit-1',
    reportNumber: 'WHU/WSR/2026/12/0001',
    createdAt: '2026-12-10T11:30:00+07:00',
    hariTanggal: 'Kamis, 10 Desember 2026',
    waktuKejadian: '11:20',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'Rio Wijayanto',
    lokasi: 'Runway 07L',
    runwayTaxiway: 'RWY 07L/25R',
    gridLocation: 'C5',
    coordinates: {
      latitude: -6.1195,
      longitude: 106.6481,
      distanceFromArpKm: 1.75
    },
    sumberInformasi: 'ATC',
    flightNumber: 'GA-102',
    operatorAirline: 'Garuda Indonesia',
    aircraftType: 'B737-800',
    registration: 'PK-GNA',
    origin: 'CGK',
    destination: 'SUB',
    posisiPesawat: 'Take-off RWY 07L',
    fasePenerbangan: 'Take-off roll',
    bagianPesawatTerdampak: 'Radome',
    indikasiKerusakan: 'Tidak ada',
    damageStatus: 'No Damage',
    damageConfirmationSource: 'Organisasi Perawatan',
    damageConfirmationDate: '2026-12-10',
    damageConfirmationNote: 'Inspeksi visual ramp check nihil penyok',
    bagianKerusakan: 'Nihil',
    dampakPenerbangan: 'Runway inspection 5 menit',
    keteranganDampak: 'Tidak ada penundaan signifikan',
    jenisWildlife: 'Layang-layang (Hirundo tahitica)',
    jumlahWildlife: 1,
    identifikasi: 'Teridentifikasi',
    kondisiWildlife: 'Mati',
    kronologiStrike: 'Kejadian benturan saat fase take-off roll.',
    tindakanUnit: {
      penerimaanInformasi: 'Info ATC Tower 11:21 WIB',
      verifikasiLokasi: 'Tim menuju RWY 07L',
      pengumpulanEvidence: 'Sampel bulu & foto didokumentasikan',
      pengamananPembersihan: 'Pembersihan runway & sweeping FOD',
      dispersalPengendalian: 'Patroli lanjutan',
      koordinasi: 'ATC Tower & AMC',
      dokumentasi: 'Tersimpan di arsip digital'
    },
    investigasiAwal: {
      spesies: 'Layang-layang',
      lokasiHotspot: 'RWY 07L',
      kondisiHabitat: 'Rumput strip pendek',
      potensiAttractant: 'Serangga rendah',
      polaFlyway: 'Melintas selatan-utara',
      indikasiPenyebab: 'Pergerakan serangga pasca gerimis'
    },
    mitigasi: ['Peningkatan frekuensi penyisiran runway'],
    rekomendasi: 'Lanjutkan evaluasi mingguan',
    evidence: {
      fotoSatwaCarcass: false,
      fotoLokasi: false,
      fotoKerusakan: false,
      video: false,
      evidenceLain: '-'
    },
    statusLaporan: 'Final Report',
    tindakLanjut: false,
    keteranganStatus: 'Inspeksi selesai',
    keteranganDokumentasi: 'Nihil'
  };
}

function makeSampleVehicle(): VehicleCheckReport {
  const base = createBlankVehicleCheckReport('WHU/VEH/2026/12/0001');
  return {
    ...base,
    isDraft: false,
    isFinal: true,
    tanggal: '2026-12-10',
    hari: 'Kamis',
    hariTanggal: 'Kamis, 10 Desember 2026',
    waktuPengecekan: '08:05',
    dinas: 'Pagi 08.00–20.00',
    pleton: 'Pleton Alpha',
    kendaraanId: 'bst-1',
    nomorLambung: 'BST 1',
    platNomor: 'B 9492 EBA',
    odometerKM: 12500,
    bbmPersen: 85,
    levelBBM: 'Penuh',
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
    amunisiFlareButir: 8,
    binokularTeropong: 'Baik',
    senterTaktisSearchlight: 'Baik',
    jaringNetGunHandling: 'Baik',
    aparKendaraan: 'Baik',
    kotakP3K: 'Baik',
    toolKitDongkrak: 'Baik',
    petugasMenyerahkan: 'Andi Pratama',
    petugasMenerima: 'Rio Wijayanto',
    supervisorLead: 'M. Danil'
  };
}

function makeSampleManual2026(): Record<number, ManualMonthlyWSREntry> {
  const map: Record<number, ManualMonthlyWSREntry> = {};
  for (let i = 0; i < 12; i++) {
    map[i] = {
      monthIndex: i,
      monthName: [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
      ][i],
      year: 2026,
      totalStrike: i === 11 ? 1 : 2,
      strikeWithDamage: 0,
      confirmedNoDamage: i === 11 ? 1 : 2,
      damageUnknown: 0,
      strikeNoDamage: i === 11 ? 1 : 2,
      totalOccurrence: 5,
      totalPatroli: 40,
      totalSatwa: 200,
      notes: i === 11 ? 'Realisasi s.d. 10 Des 2026' : 'Terkunci'
    };
  }
  return map;
}

async function runTests(): Promise<void> {
  console.log('\n======================================================');
  console.log(' TAHAP 1 - GLOBAL TEXT RULES & PDF AUDIT TESTS        ');
  console.log('======================================================\n');

  setRuntimeAcuanRegulasi(DEFAULT_ACUAN_REGULASI);
  setRuntimeKopNamaDivisi(DEFAULT_KOP_NAMA_DIVISI);

  // 1. i18n JSON dictionaries must have 0 forbidden strings in values
  const idDict = JSON.parse(fs.readFileSync(path.resolve('src/i18n/id.json'), 'utf8'));
  const enDict = JSON.parse(fs.readFileSync(path.resolve('src/i18n/en.json'), 'utf8'));
  for (const [dictName, dictObj] of [['id.json', idDict], ['en.json', enDict]] as const) {
    const entries = flattenJsonStrings(dictObj);
    for (const entry of entries) {
      assertCleanOutput(`${dictName}:${entry.path}`, entry.value);
    }
  }
  console.log('  ✓ id.json & en.json values pass zero-forbidden-term audit');

  // 2. Number formatting checks (no 2.026, comma decimals in ID, period decimals in EN)
  assert.equal(fmtYear(2026), '2026');
  assert.equal(fmtDec(0.96, 2, 'id'), '0,96');
  assert.equal(fmtDec(0.96, 2, 'en'), '0.96');
  assert.equal(fmtInt(12345, 'id'), '12.345');
  assert.equal(fmtInt(12345, 'en'), '12,345');
  assert.equal(fmtPct(12.34, 2, false, 'id'), '12,34%');
  console.log('  ✓ Number formatting produces "2026", "0,96", "12.345" cleanly');

  const patrol = makeSamplePatrol();
  const occurrence = makeSampleOccurrence();
  const strike = makeSampleStrike();
  const vehicle = makeSampleVehicle();
  const manual2026 = makeSampleManual2026();
  const execConfig = createDefaultExecutiveReportConfig();
  execConfig.monthlyAircraftMovements['2026'] = new Array(12).fill(24000);
  execConfig.targets2027.populationTarget = 300;
  execConfig.targets2027.documentSource = 'SK-WHU-2027-01';

  // 3. WhatsApp templates audit
  const waWor = generateDetailedPatrolWhatsApp(patrol);
  const waWhr = generateDetailedOccurrenceWhatsApp(occurrence);
  const waWsr = generateDetailedStrikeWhatsApp(strike);
  const waVeh = formatVehicleCheckWhatsApp(vehicle);
  assertCleanOutput('WA:WOR', waWor);
  assertCleanOutput('WA:WHR', waWhr);
  assertCleanOutput('WA:WSR', waWsr);
  assertCleanOutput('WA:VEHICLE', waVeh);
  assert.ok(waWor.includes('-6,12560') || waWor.includes('0,85'), 'WOR WA coordinates/distance should use ID decimal comma');
  console.log('  ✓ All WhatsApp templates (WOR, WHR, WSR, Vehicle) clean & comma-formatted');

  // 4. Audit WOR, WHR, WSR, Vehicle PDFs via pdfjs-dist extraction
  const worPdf = await buildPatrolPDFDocument(patrol, undefined, undefined, 'id');
  const whrPdf = await buildOccurrencePdfDocument(occurrence, undefined, undefined, 'id');
  const wsrPdf = await buildStrikePdfDocument(strike, undefined, undefined, 'id');
  const vehPdf = buildVehiclePdfDocument(vehicle, undefined, undefined, 'id');

  const worText = await extractPdfTextFromJsPdf(worPdf.doc);
  const whrText = await extractPdfTextFromJsPdf(whrPdf.doc);
  const wsrText = await extractPdfTextFromJsPdf(wsrPdf.doc);
  const vehText = await extractPdfTextFromJsPdf(vehPdf.doc);

  for (const [label, txt] of [
    ['PDF:WOR', worText],
    ['PDF:WHR', whrText],
    ['PDF:WSR', wsrText],
    ['PDF:VEHICLE', vehText]
  ] as const) {
    assertCleanOutput(label, txt);
    assert.ok(
      txt.includes(formatOfficialFooter('id', DEFAULT_ACUAN_REGULASI)),
      `[${label}] Official ARFF footer missing`
    );
    assert.ok(txt.includes(DEFAULT_KOP_NAMA_DIVISI), `[${label}] Default Kop Nama Divisi missing`);
  }
  console.log('  ✓ WOR, WHR, WSR, and Vehicle PDFs pass full text audit');

  // 5. Audit Daily Activity Report & Daily Summary PDFs
  const dailyConfig = cloneDefaultDailyMasterConfig();
  const dailyReport = createBlankDailyReport(dailyConfig);
  dailyReport.reportNumber = 'WHU/LKH/2026/12/0001';
  dailyReport.isDraft = false;
  dailyReport.tanggal = '2026-12-10';
  dailyReport.peleton = 'Pleton Alpha';
  dailyReport.dinas = 'Pagi 08.00–20.00';
  dailyReport.personel = ['Rio Wijayanto'];
  dailyReport.timeline = [
    { id: 't1', jamMulai: '08:00', jamSelesai: '09:30', namaKegiatan: 'Patroli Pagi', uraian: 'Area runway aman' }
  ];
  dailyReport.statusKendaraan = [
    { vehicleId: 'veh-bst1', kode: 'BST 1', platNomor: 'B 9492 EBA', pemakaian: 'Patroli WHU', kondisi: 'Serviceable', bbmPersen: 85 }
  ];
  dailyReport.ringkasan = 'Situasi operasional terkendali';

  const dailyPdf = buildDailyActivityPdfDocument(dailyReport, dailyConfig);
  const dailyText = await extractPdfTextFromJsPdf(dailyPdf);
  assertCleanOutput('PDF:DAILY_LKH', dailyText);
  assert.ok(dailyText.includes(formatOfficialFooter('id')), 'Daily LKH footer missing');

  const summaryPdf = buildDailySummaryPdfDocument({
    items: [
      {
        type: 'patrol',
        id: patrol.id,
        number: patrol.reportNumber,
        date: patrol.hariTanggal,
        dateIso: patrol.createdAt,
        pleton: patrol.pleton,
        dinas: patrol.dinas,
        pod: 'Rio Wijayanto',
        summary: 'Patroli Runway 1',
        highlight: '14 ekor',
        raw: patrol
      },
      {
        type: 'vehicle',
        id: vehicle.id,
        number: vehicle.reportNumber,
        date: vehicle.hariTanggal || '',
        dateIso: vehicle.createdAt,
        pleton: vehicle.pleton,
        dinas: vehicle.dinas,
        pod: 'Rio Wijayanto',
        summary: 'BST 1 Serviceable',
        highlight: 'BBM 85%',
        raw: vehicle
      }
    ],
    periodLabel: '10 Desember 2026',
    generatedBy: 'Rio Wijayanto',
    lang: 'id'
  });
  const summaryText = await extractPdfTextFromJsPdf(summaryPdf.doc);
  assertCleanOutput('PDF:DAILY_SUMMARY', summaryText);
  assert.ok(summaryText.includes(formatOfficialFooter('id')), 'Daily summary footer missing');
  console.log('  ✓ Daily Activity Report (LKH) & Daily Summary PDFs pass audit');

  // 6. Audit WBWHI Analytics PDF
  const obsRecord: WeatherObservationRecord = {
    id: 'obs-1',
    airportIcao: 'WIII',
    airportIata: 'CGK',
    source: 'METAR_WIII',
    sourceName: 'METAR WIII',
    dataType: 'ACTUAL_OBSERVATION',
    observationTimestampUtc: '2026-12-10T01:00:00.000Z',
    observationTimestampWib: '10 Des 2026 08:00 WIB',
    retrievedAtUtc: '2026-12-10T01:00:00.000Z',
    createdAt: '2026-12-10T01:00:00.000Z',
    updatedAt: '2026-12-10T01:00:00.000Z',
    temperatureC: 30.5,
    relativeHumidityPct: 75,
    windSpeedKt: 8,
    windDirectionDeg: 80,
    windDirectionCardinal: 'E',
    windGustKt: null,
    rainfallMm: 0,
    visibilityM: 10000,
    cloudCoverageOktas: 3,
    cloudCoveragePct: 37,
    cloudCeilingFt: 2500,
    atmosphericPressureHpa: 1011.2,
    dewPointC: 24.5,
    weatherPhenomena: 'FEW025',
    weatherDescription: 'Cerah Berawan',
    thunderstorm: false,
    rawReport: 'METAR WIII',
    flightCategory: 'VFR',
    dataQualityStatus: 'VALID'
  };
  const evRecord: WildlifeEventRecord = {
    id: 'ev-1',
    sourceReportType: 'WOR',
    reportId: patrol.id,
    reportNumber: patrol.reportNumber,
    eventTimestampUtc: '2026-12-10T01:15:00.000Z',
    eventTimestampWib: '2026-12-10 08:15 WIB',
    dateKeyWib: '2026-12-10',
    hourWib: 8,
    timeBucket: 'PAGI',
    speciesRaw: 'Kuntul Kerbau',
    speciesCanonical: 'Kuntul Kerbau',
    speciesLatin: 'Bubulcus ibis',
    speciesCategory: 'WATERBIRD',
    whmpRiskTier: 'TINGGI',
    count: 14,
    zoneId: 1,
    zoneName: 'Zona 1 (Runway Selatan 07R/25L)',
    subAreaName: 'Runway strip',
    runwayOrGrid: 'RWY 07R/25L',
    latitude: -6.1256,
    longitude: 106.6559,
    behaviorOrPhase: 'Mencari makan',
    condition: 'Hidup',
    hasDamage: false,
    flightNumber: null,
    airline: null,
    aircraftType: null,
    reportedWeatherText: 'Cerah Berawan',
    reportedTempC: 30.5,
    isDraft: false,
    weatherMatchStatus: 'MATCHED_ACTUAL',
    matchedWeather: {
      observationId: obsRecord.id,
      source: 'METAR_WIII',
      dataType: 'ACTUAL_OBSERVATION',
      observationTimestampUtc: obsRecord.observationTimestampUtc,
      observationTimestampWib: obsRecord.observationTimestampWib,
      deltaMinutes: 15,
      temperatureC: 30.5,
      relativeHumidityPct: 75,
      windSpeedKt: 8,
      windDirectionDeg: 80,
      windDirectionCardinal: 'E',
      windGustKt: null,
      rainfallMm: 0,
      visibilityM: 10000,
      cloudCoverageOktas: 3,
      cloudCeilingFt: 2500,
      atmosphericPressureHpa: 1011.2,
      weatherDescription: 'Cerah Berawan',
      thunderstorm: false
    }
  };
  const wbwhiAnalytics = computeWbwhiAnalyticsSummary({
    observations: [obsRecord],
    events: [evRecord],
    nowMs: Date.parse('2026-12-10T02:00:00.000Z')
  });
  const wbwhiPdf = buildWbwhiAnalyticsPdfDocument(wbwhiAnalytics, {
    periodLabel: 'Desember 2026',
    operatorName: 'Rio Wijayanto'
  });
  const wbwhiText = await extractPdfTextFromJsPdf(wbwhiPdf);
  assertCleanOutput('PDF:WBWHI', wbwhiText);
  assert.ok(wbwhiText.includes(DEFAULT_KOP_NAMA_DIVISI), 'WBWHI PDF Kop Nama Divisi missing');
  console.log('  ✓ WBWHI Analytics PDF passes audit');

  // 7. Audit Executive PDF (2026 ID, 2026 EN, Baseline 2025, Monthly Draft, Archive Stats)
  const dataset2026Id = buildExecutiveReportDataset({
    yearNum: 2026,
    patrols: [patrol],
    occurrences: [occurrence],
    strikes: [strike],
    monthlyDocuments: [],
    manualEntries: manual2026,
    config: execConfig,
    lang: 'id'
  });
  const exec2026Id = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    officerNip: '20243777',
    metricFocus: 'strikes',
    dataset: dataset2026Id,
    patrols: [patrol],
    occurrences: [occurrence],
    strikes: [strike],
    monthlyDocuments: [],
    manualEntries: manual2026,
    config: execConfig,
    includeMultiYearAndSpecies: true,
    lang: 'id'
  });
  const exec2026IdText = await extractPdfTextFromBytes(exec2026Id.bytes);
  assertCleanOutput('PDF:EXEC_2026_ID', exec2026IdText);
  assert.ok(exec2026IdText.includes(CORPORATE_CLASSIFICATION_ID), 'New ARFF corporate classification missing');

  const exec2026En = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    metricFocus: 'strikes',
    dataset: buildExecutiveReportDataset({
      yearNum: 2026,
      patrols: [patrol],
      occurrences: [occurrence],
      strikes: [strike],
      monthlyDocuments: [],
      manualEntries: manual2026,
      config: execConfig,
      lang: 'en'
    }),
    patrols: [patrol],
    occurrences: [occurrence],
    strikes: [strike],
    monthlyDocuments: [],
    manualEntries: manual2026,
    config: execConfig,
    includeMultiYearAndSpecies: true,
    lang: 'en'
  });
  assertCleanOutput('PDF:EXEC_2026_EN', await extractPdfTextFromBytes(exec2026En.bytes));

  const exec2025 = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2025',
    officerName: 'Rio Wijayanto',
    metricFocus: 'strikes',
    dataset: buildExecutiveReportDataset({
      yearNum: 2025,
      patrols: [],
      occurrences: [],
      strikes: [],
      monthlyDocuments: [],
      config: execConfig,
      lang: 'id'
    }),
    patrols: [],
    occurrences: [],
    strikes: [],
    monthlyDocuments: [],
    config: execConfig,
    includeMultiYearAndSpecies: true,
    lang: 'id'
  });
  assertCleanOutput('PDF:EXEC_2025', await extractPdfTextFromBytes(exec2025.bytes));

  const monthlyDraft = generateMonthlyReportDraftJSON([patrol], [occurrence], [strike], {
    periodeBulan: 'Desember',
    periodeTahun: 2026,
    tanggalPenerbitan: '10 Desember 2026',
    nomorDokumen: 'WHU-CORP-BLN/2026/12/CGK',
    dibuatOleh: 'Rio Wijayanto'
  });
  const monthlyDraftPdf = buildMonthlyDraftCorporatePdfDocument(monthlyDraft, 'id');
  const monthlyDraftText = await extractPdfTextFromJsPdf(monthlyDraftPdf.doc);
  assertCleanOutput('PDF:MONTHLY_DRAFT', monthlyDraftText);

  const archivePdf = buildArchiveStatsCorporatePdfDocument({
    yearFilter: '2026',
    buckets: [
      {
        monthIndex: 11,
        shortMonth: 'Des',
        totalStrike: 1,
        strikeWithDamage: 0,
        totalOccurrence: 1,
        totalPatroli: 1,
        totalSatwa: 14
      }
    ],
    documents: [],
    lang: 'id'
  });
  assertCleanOutput('PDF:ARCHIVE', await extractPdfTextFromJsPdf(archivePdf.doc));
  console.log('  ✓ Executive (ID/EN/2025), Monthly Draft, and Archive Stats PDFs pass audit');

  // 8. Admin override propagation for acuanRegulasi and kopNamaDivisi
  const customReg = 'ICAO Doc 9137 Part 3 Edisi 5 (Custom CGK)';
  const customDiv = 'ARFF & WILDLIFE SAFETY DIVISION';
  setRuntimeAcuanRegulasi(customReg);
  setRuntimeKopNamaDivisi(customDiv);
  const customExecConfig = {
    ...execConfig,
    acuanRegulasi: customReg,
    standardRef: customReg,
    kopNamaDivisi: customDiv
  };
  const customExec = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    metricFocus: 'strikes',
    dataset: buildExecutiveReportDataset({
      yearNum: 2026,
      patrols: [patrol],
      occurrences: [occurrence],
      strikes: [strike],
      monthlyDocuments: [],
      manualEntries: manual2026,
      config: customExecConfig,
      lang: 'id'
    }),
    patrols: [patrol],
    occurrences: [occurrence],
    strikes: [strike],
    monthlyDocuments: [],
    manualEntries: manual2026,
    config: customExecConfig,
    includeMultiYearAndSpecies: true,
    lang: 'id'
  });
  const customExecText = await extractPdfTextFromBytes(customExec.bytes);
  assert.ok(customExecText.includes(customReg), 'Custom acuanRegulasi must propagate into Executive PDF');
  assert.ok(customExecText.includes(customDiv), 'Custom kopNamaDivisi must propagate into Executive PDF');

  const customWorText = await extractPdfTextFromJsPdf(
    (await buildPatrolPDFDocument(patrol, undefined, undefined, 'id')).doc
  );
  assert.ok(customWorText.includes(customReg), 'Custom acuanRegulasi must propagate into WOR PDF footer');
  assert.ok(customWorText.includes(customDiv), 'Custom kopNamaDivisi must propagate into WOR PDF header');

  // Restore runtime defaults
  setRuntimeAcuanRegulasi(DEFAULT_ACUAN_REGULASI);
  setRuntimeKopNamaDivisi(DEFAULT_KOP_NAMA_DIVISI);
  console.log('  ✓ Dynamic Admin acuanRegulasi & kopNamaDivisi propagate across PDFs');

  // 9. Officer free-text scanner detects legacy terms WITHOUT mutating saved reports
  const freeTextPatrol = {
    ...patrol,
    rutePatroli: 'Sisir area airside sekitar RWY 07R',
    habitatManagement: 'Sesuai pedoman KP 326 lama'
  };
  const freeTextOcc = {
    ...occurrence,
    kronologi: 'Kawanan burung muncul di sisi udara barat'
  };
  const originalRute = freeTextPatrol.rutePatroli;
  const originalKronologi = freeTextOcc.kronologi;
  const scanRes = scanReportFreeTextForRestrictedTerms({
    patrols: [freeTextPatrol],
    occurrences: [freeTextOcc],
    strikes: [strike],
    vehicleReports: [vehicle],
    dailyReports: [dailyReport]
  });
  assert.equal(scanRes.scannedReportsCount, 5);
  assert.equal(scanRes.items.length, 3);
  assert.equal(freeTextPatrol.rutePatroli, originalRute, 'Officer patrol free-text MUST NOT be mutated');
  assert.equal(freeTextOcc.kronologi, originalKronologi, 'Officer occurrence free-text MUST NOT be mutated');
  console.log('  ✓ Read-only Admin scanner detects legacy officer free text without mutation');

  console.log('\n✓ All Tahap 1 text rules, formatting, & PDF audit tests passed!\n');
}

runTests().catch((err) => {
  console.error('❌ Tahap 1 audit test failed:', err);
  process.exit(1);
});
