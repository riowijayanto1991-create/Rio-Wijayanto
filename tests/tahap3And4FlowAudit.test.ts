import assert from 'node:assert/strict';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  buildVehiclePdfFile,
  buildPatrolPdfFile,
  buildOccurrencePdfFile,
  buildStrikePdfFile
} from '../src/utils/pdfExport';
import { createBlankVehicleCheckReport } from '../src/utils/vehicleCheckEngine';
import {
  buildWhatsAppShareUrl,
  generateWhatsAppMessage,
  normalizeWhatsAppPhone
} from '../src/utils/notificationService';
import type {
  OccurrenceReport,
  PatrolReport,
  VehicleCheckReport,
  WildlifeStrikeReport
} from '../src/types';

async function extractPdfTextFromFile(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const loadingTask = getDocument({ data: bytes, verbosity: 0 });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => ('str' in item ? item.str : '')).filter(Boolean).join(' '));
  }
  await loadingTask.destroy();
  return pages.join('\n');
}

function assertNoBannedWords(text: string, label: string): void {
  const lower = text.toLowerCase();
  assert.equal(/\bkp\s*326\b/i.test(lower), false, `${label} must not contain KP 326`);
  assert.equal(/\bairside\b/i.test(lower), false, `${label} must not contain airside`);
  assert.equal(/\bsisi\s+udara\b/i.test(lower), false, `${label} must not contain sisi udara`);
}

async function runTests(): Promise<void> {
  console.log('\n======================================================');
  console.log(' TAHAP 3 & 4 - PDF FILE BUILDERS & WHATSAPP 3-TIER FLOW');
  console.log('======================================================\n');

  const samplePatrol: PatrolReport = {
    id: 'patrol-audit-1',
    reportNumber: 'WHU/WOR/2026/05/0012',
    createdAt: '2026-05-14T06:30:00.000Z',
    hariTanggal: 'Kamis, 14 Mei 2026',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    periodePatroli: 'Awal',
    kendaraanKode: 'BST 1',
    kendaraanPlat: 'B 9012 UYA',
    pod: ['AHMAD FAUZI', 'BUDI SANTOSO'],
    waktuPatroli: '08:15 - 09:45 WIB',
    durasi: '1 jam 30 menit',
    cuaca: 'Cerah',
    suhu: '31°C',
    situasiOperasional: 'Pergerakan pesawat normal pada Runway 1 dan Runway 2.',
    rutePatroli: 'Perimeter Timur -> Runway 1 -> Apron Cargo',
    zoneConfigVersion: 1,
    zoneEntries: [],
    zoneFindings: [],
    temuanSatwa: [{ id: 's-1', spesies: 'Kuntul Kerbau', jumlah: 4, keterangan: 'Terhalau keluar area strip' }],
    totalPopulasiTeramati: 4,
    kondisiVegetasi: 'Rumput terawat baik',
    kondisiDrainase: 'Aliran lancar',
    potensiAttractant: 'Nihil genangan permanen',
    habitatManagement: 'Koordinasi pemotongan rumput terjadwal',
    areaPerhatian: 'Saluran timur zona 1',
    nonLethal: {
      mobileDispersal: 'Patroli mobile kendaraan BST 1',
      auditoryDeterrent: 'Sirine & klakson operasional',
      visualDeterrent: 'Lampu strobo kendaraan',
      monitoringFlyway: 'Pergerakan satwa menjauh ke utara'
    },
    selectiveLethal: { totalLethal: 0, items: [] },
    kesimpulan: ['Area runway bebas satwa setelah penghalauan'],
    mitigasi: ['Patroli ulang pada jam sibuk sore'],
    reportStatusCode: 'PENDING_VERIFICATION'
  };

  const sampleOccurrence: OccurrenceReport = {
    id: 'occ-audit-1',
    reportNumber: 'WHU/WHR/2026/05/0003',
    createdAt: '2026-05-14T10:15:00.000Z',
    hariTanggal: 'Kamis, 14 Mei 2026',
    waktuKejadian: '10:05',
    pleton: 'Pleton Bravo',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'AHMAD FAUZI',
    lokasi: 'Shoulder Runway 07R',
    gridLocation: 'C-04',
    runwayTaxiwayArea: 'Runway 1 (07R/25L)',
    jenisOccurrence: 'Keberadaan Satwa di Runway Strip',
    kronologi: 'Petugas mendeteksi kawanan burung di tepi shoulder selatan saat patroli.',
    jenisSatwa: 'Blekok Sawah',
    jumlahSatwa: 3,
    kondisiSatwa: 'Hidup',
    aktivitasPergerakan: 'Mencari makan di rumput basah',
    cuaca: 'Berawan',
    suhu: '30°C',
    visibility: '10 km',
    kondisiRunwayTaxiway: 'Kering dan bersih',
    aktivitasPergerakanPesawat: 'Take-off bergantian',
    jenisPotensiHazard: 'Risiko lintasan rendah dekat runway',
    potensiDampakOperasi: 'Potensi penundaan keberangkatan singkat',
    tindakan: {
      deteksiMonitoring: 'Pemantauan binokuler',
      mobileDispersal: 'Penghalauan dengan kendaraan patroli',
      auditoryVisualDeterrent: 'Sirine singkat 2 kali',
      koordinasi: 'Koordinasi tower & AMC',
      tindakanLainnya: '-'
    },
    hasilPenanganan: 'Satwa berpindah keluar pagar bandara',
    status: 'Selesai',
    rekomendasiMitigasi: ['Periksa pemangkasan rumput zona selatan'],
    fotoVideoAda: false,
    keteranganDokumentasi: ''
  };

  const sampleStrike: WildlifeStrikeReport = {
    id: 'wsr-audit-1',
    reportNumber: 'WHU/WSR/2026/05/0002',
    createdAt: '2026-05-14T14:20:00.000Z',
    hariTanggal: 'Kamis, 14 Mei 2026',
    waktuKejadian: '14:10',
    pleton: 'Pleton Charlie',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'AHMAD FAUZI',
    lokasi: 'Runway 07L / Taxiway N',
    runwayTaxiway: 'Runway 2 (07L/25R)',
    sumberInformasi: 'Pilot/Crew',
    operatorAirline: 'Garuda Indonesia',
    flightNumber: 'GA-152',
    aircraftType: 'B737-800',
    registration: 'PK-GNA',
    origin: 'CGK',
    destination: 'DPS',
    posisiPesawat: 'Gate E3',
    jenisWildlife: 'Layang-layang Asia',
    jumlahWildlife: 1,
    identifikasi: 'Teridentifikasi',
    kondisiWildlife: 'Mati',
    kronologiStrike: 'Pilot melaporkan benturan satwa ringan saat rotasi lepas landas.',
    fasePenerbangan: 'Take-off roll',
    bagianPesawatTerdampak: 'Radome',
    indikasiKerusakan: 'Tidak ada',
    bagianKerusakan: '-',
    damageStatus: 'No Damage',
    damageConfirmationSource: 'Operator Pesawat',
    damageConfirmationDate: '2026-05-14',
    damageConfirmationNote: 'Ramp check engineering tanpa penyok atau retak',
    dampakPenerbangan: 'Tidak Ada',
    keteranganDampak: 'Tidak ada dampak operasional',
    tindakanUnit: {
      penerimaanInformasi: 'Diterima dari ATC',
      verifikasiLokasi: 'Penyisiran runway 2',
      pengumpulanEvidence: 'Temuan 1 bangkai burung',
      pengamananPembersihan: 'Runway bersih FOD',
      dispersalPengendalian: 'Patroli lanjutan 30 menit',
      koordinasi: 'Koordinasi AOCC & teknik maskapai',
      dokumentasi: 'Didokumentasikan'
    },
    investigasiAwal: {
      spesies: 'Hirundo rustica',
      lokasiHotspot: 'Runway 2 tengah',
      kondisiHabitat: 'Rumput pendek',
      potensiAttractant: 'Serangga pasca hujan',
      polaFlyway: 'Timur ke barat',
      indikasiPenyebab: 'Kemunculan serangga terbang'
    },
    mitigasi: ['Sweeping tambahan sebelum peak sore'],
    rekomendasi: 'Koordinasi inspeksi lanjutan',
    evidence: {
      fotoSatwaCarcass: false,
      fotoLokasi: false,
      fotoKerusakan: false,
      video: false,
      evidenceLain: '-'
    },
    statusLaporan: 'Final Report',
    tindakLanjut: false,
    keteranganStatus: 'Runway clear & operasional normal'
  };

  const sampleVehicle: VehicleCheckReport = {
    ...createBlankVehicleCheckReport('WHU/VEH/2026/05/0004'),
    id: 'veh-audit-1',
    createdAt: '2026-05-14T07:05:00.000Z',
    tanggal: '2026-05-14',
    hari: 'Kamis',
    hariTanggal: 'Kamis, 14 Mei 2026',
    waktuPengecekan: '07:00',
    pleton: 'Pleton Alpha',
    dinas: 'Pagi 08.00–20.00',
    kendaraanId: 'bst-1',
    nomorLambung: 'BST 1',
    platNomor: 'B 9012 UYA',
    merkModel: 'Mitsubishi Triton',
    petugasMenyerahkan: 'BUDI SANTOSO',
    petugasMenerima: 'AHMAD FAUZI',
    supervisorLead: 'RACHMADITYA',
    odometerKM: 45210,
    bbmPersen: 85,
    levelBBM: 'Penuh (100%)',
    amunisiFlareButir: 12,
    statusKelayakan: 'SIAP OPERASI (SERVICEABLE)',
    catatanKerusakanKendala: 'Nihil temuan kerusakan',
    catatanSerahTerima: 'Unit siap operasional',
    fotos: []
  };

  // 1. All 4 PDF File builders return valid non-empty File instances & clean text
  const [worFile, whrFile, wsrFile] = await Promise.all([
    buildPatrolPdfFile(samplePatrol),
    buildOccurrencePdfFile(sampleOccurrence),
    buildStrikePdfFile(sampleStrike)
  ]);
  const vehFile = buildVehiclePdfFile(sampleVehicle);

  for (const [label, file, expectedSuffix] of [
    ['WOR', worFile, '_WOR.pdf'],
    ['WHR', whrFile, '_WHR.pdf'],
    ['WSR', wsrFile, '_WSR.pdf'],
    ['VEH', vehFile, '.pdf']
  ] as const) {
    assert.equal(file instanceof File, true, `${label} must return a File instance`);
    assert.equal(file.type, 'application/pdf', `${label} MIME must be application/pdf`);
    assert.ok(file.name.endsWith(expectedSuffix), `${label} filename (${file.name}) should end with ${expectedSuffix}`);
    assert.ok(file.size > 2000, `${label} PDF file size (${file.size}) must be > 2KB`);

    const pdfText = await extractPdfTextFromFile(file);
    assert.ok(pdfText.includes('PT ANGKASA PURA INDONESIA'), `${label} PDF must contain corporate header`);
    assert.ok(pdfText.includes('ICAO Doc 9137 Part 3'), `${label} PDF must include acuan regulasi`);
    assertNoBannedWords(pdfText, `${label} PDF`);
  }

  const wsrText = await extractPdfTextFromFile(wsrFile);
  assert.ok(wsrText.includes('No Damage'), 'WSR PDF must show 5-category damage status');
  assert.ok(wsrText.includes('GA-152'), 'WSR PDF must include flight number');

  // 2. WhatsApp Phone Normalization & URL Builder (Tier 2 fallback & direct contact target)
  assert.equal(normalizeWhatsAppPhone('0812-3456-7890'), '6281234567890');
  assert.equal(normalizeWhatsAppPhone('+62 811 988 7766'), '628119887766');
  assert.equal(normalizeWhatsAppPhone('81311223344'), '6281311223344');
  assert.equal(normalizeWhatsAppPhone('123'), '');
  assert.equal(normalizeWhatsAppPhone(''), '');

  const groupUrl = buildWhatsAppShareUrl('Halo WHU');
  assert.equal(groupUrl, 'https://wa.me/?text=Halo%20WHU');

  const directUrl = buildWhatsAppShareUrl('Laporan WSR', '0812-3456-7890');
  assert.equal(directUrl, 'https://wa.me/6281234567890?text=Laporan%20WSR');

  // 3. WhatsApp Messages (DETAILED & CONCISE across all 4 types) contain key info and no banned words
  const waPairs: Array<['PATROL' | 'OCCURRENCE' | 'STRIKE' | 'VEHICLE', any, string]> = [
    ['PATROL', samplePatrol, samplePatrol.reportNumber],
    ['OCCURRENCE', sampleOccurrence, sampleOccurrence.reportNumber],
    ['STRIKE', sampleStrike, sampleStrike.flightNumber],
    ['VEHICLE', sampleVehicle, sampleVehicle.nomorLambung]
  ];

  for (const [kind, payload, expectedSnippet] of waPairs) {
    const detailed = generateWhatsAppMessage(kind, payload, 'DETAILED');
    const concise = generateWhatsAppMessage(kind, payload, 'CONCISE');
    assert.ok(detailed.includes(expectedSnippet), `${kind} DETAILED WA message must contain ${expectedSnippet}`);
    assert.ok(concise.includes(expectedSnippet), `${kind} CONCISE WA message must contain ${expectedSnippet}`);
    assertNoBannedWords(detailed, `${kind} DETAILED WA`);
    assertNoBannedWords(concise, `${kind} CONCISE WA`);
  }

  console.log('✓ All Tahap 3 & Tahap 4 checks passed.');
}

void runTests();
