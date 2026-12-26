import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import {
  buildExecutiveReportDataset,
  createDefaultExecutiveReportConfig,
  validateExecutiveReportDataset
} from '../src/utils/executiveReportEngine';
import {
  ExecutivePdfIntegrityError,
  generateWildlifeExecutivePdfArtifact
} from '../src/utils/corporatePdfReport';
import { fmtYear } from '../src/utils/numberFormat';
import {
  ManualMonthlyWSREntry,
  PatrolReport,
  WildlifeStrikeReport
} from '../src/types';

async function extractPdfPagesText(bytes: Uint8Array): Promise<string[]> {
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
  return pages;
}

function buildJanToNovManualEntries(): Record<number, ManualMonthlyWSREntry> {
  const strikePattern = [3, 2, 1, 2, 1, 2, 1, 2, 3, 2, 3]; // sum = 22
  const occPattern = [6, 5, 4, 5, 4, 5, 6, 5, 7, 6, 7]; // sum = 60
  const patrolPattern = [60, 56, 62, 60, 62, 60, 62, 62, 60, 62, 60]; // sum = 666
  const birdPattern = [420, 380, 310, 340, 290, 260, 310, 350, 410, 460, 520]; // sum = 4050

  const map: Record<number, ManualMonthlyWSREntry> = {};
  for (let i = 0; i < 11; i++) {
    map[i] = {
      monthIndex: i,
      monthName: [
        'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
        'Juli', 'Agustus', 'September', 'Oktober', 'November'
      ][i],
      year: 2026,
      totalStrike: strikePattern[i],
      strikeWithDamage: 0,
      strikeNoDamage: strikePattern[i],
      totalOccurrence: occPattern[i],
      totalPatroli: patrolPattern[i],
      totalSatwa: birdPattern[i],
      notes: 'Terkunci & tervalidasi'
    };
  }
  return map;
}

function buildSample2026Patrols(includeDec: boolean): PatrolReport[] {
  const basePatrol: PatrolReport = {
    id: 'pat-2026-jan-1',
    reportNumber: 'WHU/WOR/2026/01/0001',
    createdAt: '2026-01-12T08:30:00+07:00',
    hariTanggal: 'Senin, 12 Januari 2026',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    kendaraanKode: 'BST 1',
    pod: ['Rio Wijayanto'],
    waktuPatroli: '08:00 - 10:00',
    durasi: '2 jam',
    cuaca: 'Cerah',
    suhu: '30',
    situasiOperasional: 'Normal',
    rutePatroli: 'Perimeter & Runway 07R-25L',
    temuanSatwa: [
      {
        id: 'obs-1',
        spesies: 'Bangau Bluwok (Milky Stork) - Mycteria cinerea',
        jumlah: 180,
        keterangan: 'Foraging di RWY 07R'
      },
      {
        id: 'obs-2',
        spesies: 'Kuntul Kerbau (Cattle Egret)',
        jumlah: 620,
        keterangan: 'Flocking di RWY 07R'
      },
      {
        id: 'obs-3',
        spesies: 'Burung Gereja (Eurasian Tree Sparrow)',
        jumlah: 510,
        keterangan: 'Perching di Taxiway'
      }
    ],
    totalPopulasiTeramati: 1310,
    kondisiVegetasi: 'Pendek',
    kondisiDrainase: 'Lancar',
    potensiAttractant: 'Nihil',
    habitatManagement: 'Pemotongan rumput rutin',
    areaPerhatian: 'Nihil',
    nonLethal: {
      mobileDispersal: 'Dilakukan',
      auditoryDeterrent: 'Auditory Bird Scarer',
      visualDeterrent: 'Nihil',
      monitoringFlyway: 'Aktif'
    },
    selectiveLethal: {
      items: [],
      totalLethal: 0
    },
    kesimpulan: ['Aktivitas satwa terkendali.'],
    mitigasi: ['Lanjutkan patroli rutin.']
  };

  const patrols: PatrolReport[] = [basePatrol];

  if (includeDec) {
    patrols.push({
      ...basePatrol,
      id: 'pat-2026-dec-1',
      reportNumber: 'WHU/WOR/2026/12/0001',
      hariTanggal: 'Selasa, 10 Desember 2026',
      temuanSatwa: [
        {
          id: 'obs-dec-1',
          spesies: 'Kuntul Kerbau (Cattle Egret)',
          jumlah: 145,
          keterangan: 'Flying di RWY 07R'
        }
      ],
      totalPopulasiTeramati: 145,
      createdAt: '2026-12-10T09:00:00+07:00'
    });
  }
  return patrols;
}

function buildSample2026Strikes(includeDec: boolean): WildlifeStrikeReport[] {
  const janStrike: WildlifeStrikeReport = {
    id: 'wsr-2026-01',
    reportNumber: 'WSR/CGK/2026/001',
    createdAt: '2026-01-14T14:20:00+07:00',
    hariTanggal: 'Rabu, 14 Januari 2026',
    waktuKejadian: '14:20',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'Rio Wijayanto',
    lokasi: 'RWY 07R',
    runwayTaxiway: 'RWY 07R',
    sumberInformasi: 'ATC',
    operatorAirline: 'Garuda Indonesia',
    flightNumber: 'GA-101',
    aircraftType: 'B737-800',
    registration: 'PK-GNA',
    origin: 'SUB',
    destination: 'CGK',
    posisiPesawat: 'Final RWY 07R',
    jenisWildlife: 'Kuntul Kerbau (Cattle Egret)',
    jumlahWildlife: 1,
    identifikasi: 'Teridentifikasi',
    kondisiWildlife: 'Mati',
    kronologiStrike: 'Bird strike ringan saat final approach RWY 07R.',
    fasePenerbangan: 'Approach',
    bagianPesawatTerdampak: 'Radome',
    indikasiKerusakan: 'Tidak ada',
    bagianKerusakan: 'Tidak ada',
    dampakPenerbangan: 'Tidak ada',
    keteranganDampak: 'Pesawat mendarat normal.',
    tindakanUnit: {
      penerimaanInformasi: 'Diterima dari ATC',
      verifikasiLokasi: 'Runway check dilakukan',
      pengumpulanEvidence: 'Bangkai diamankan',
      pengamananPembersihan: 'Runway cleared',
      dispersalPengendalian: 'Patroli dispersal',
      koordinasi: 'Koordinasi AMC & ATC',
      dokumentasi: 'Terdokumentasi'
    },
    investigasiAwal: {
      spesies: 'Kuntul Kerbau (Cattle Egret)',
      lokasiHotspot: 'RWY 07R',
      kondisiHabitat: 'Rumput pendek',
      potensiAttractant: 'Serangga pasca hujan',
      polaFlyway: 'Timur-Barat',
      indikasiPenyebab: 'Lintasan mencari makan'
    },
    mitigasi: ['Patroli intensif approach RWY 07R'],
    rekomendasi: 'Lanjutkan pemotongan rumput berkala',
    evidence: {
      fotoSatwaCarcass: true,
      fotoLokasi: true,
      fotoKerusakan: false,
      video: false,
      evidenceLain: ''
    },
    statusLaporan: 'Final Report',
    tindakLanjut: true,
    keteranganStatus: 'Closed'
  };
  if (!includeDec) return [janStrike];
  return [
    janStrike,
    {
      ...janStrike,
      id: 'wsr-2026-12',
      reportNumber: 'WSR/CGK/2026/024',
      hariTanggal: 'Jumat, 12 Desember 2026',
      jenisWildlife: 'Burung Gereja (Eurasian Tree Sparrow)',
      createdAt: '2026-12-12T10:15:00+07:00'
    }
  ];
}

async function runTests() {
  console.log('Running Executive PDF Verification & Integrity Suite...');

  // Verify year formatting guard
  assert.equal(fmtYear(2026), '2026');
  assert.equal(fmtYear('2026'), '2026');

  const exportDir = process.env.EXPORT_VERIFY_DIR;
  if (exportDir) {
    fs.mkdirSync(exportDir, { recursive: true });
  }

  const baseConfig = createDefaultExecutiveReportConfig();
  baseConfig.monthlyAircraftMovements['2026'] = [
    31200, 29400, 32100, 31800, 32500, 31900, 33100, 32800, 31700, 32900, 32400, 0
  ];

  // =========================================================================
  // SCENARIO A: Dec 2026 POPULATED & BERJALAN (asOf = 2026-12-15, unlocked)
  // =========================================================================
  const manualA = buildJanToNovManualEntries();
  manualA[11] = {
    monthIndex: 11,
    monthName: 'Desember',
    year: 2026,
    totalStrike: 2,
    strikeWithDamage: 0,
    strikeNoDamage: 2,
    totalOccurrence: 3,
    totalPatroli: 28,
    totalSatwa: 245,
    notes: 'Data 1-15 Des 2026, belum final'
  };

  const artA = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    officerNip: '20243777',
    asOfDate: new Date('2026-12-15T10:30:00+07:00'),
    patrols: buildSample2026Patrols(true),
    strikes: buildSample2026Strikes(true),
    occurrences: [],
    monthlyDocuments: [],
    manualEntries: manualA,
    config: baseConfig,
    includeMultiYearAndSpecies: true,
    lang: 'id'
  });

  if (exportDir) fs.writeFileSync(path.join(exportDir, 'scenario_A_dec_populated.pdf'), artA.bytes);

  const pagesA = await extractPdfPagesText(artA.bytes);
  const fullTextA = pagesA.join('\n');

  assert.equal(artA.isDraftWatermark, false);
  assert.equal(artA.dataset.integrity.passed, true);
  assert.ok(pagesA.length >= 4 && pagesA.length <= 5, `Expected 4-5 pages for Scenario A, got ${pagesA.length}`);
  assert.ok(fullTextA.includes('WHU-CORP-STAT/2026/CGK-01'), 'Doc number missing');
  assert.ok(fullTextA.includes('ICAO Doc 9137 Part 3'), 'Regulation ref missing');
  assert.ok(fullTextA.includes('RACHMADITYA'), 'Signatory name missing');
  assert.ok(fullTextA.includes('20242233'), 'Signatory NIP missing');
  assert.ok(fullTextA.includes('20243777'), 'Officer NIP missing');
  assert.ok(fullTextA.includes('YTD 1 Jan - 15 Des 2026'), 'YTD badge missing');
  assert.ok(fullTextA.includes('SUBTOTAL JAN-NOV (FINAL)'), 'Subtotal Jan-Nov (Final) missing');
  assert.ok(fullTextA.includes('TOTAL YTD s.d. 15 Des (termasuk Des berjalan)'), 'TOTAL YTD s.d. <tanggal> (termasuk Des berjalan) missing');
  assert.ok(fullTextA.includes('Jan-Nov: 22 + Des (s.d. 15 Des): 2'), 'KPI card Jan-Nov + Des formula breakdown missing');
  assert.ok(fullTextA.includes('Berjalan s.d. 15 Des'), 'December status badge "Berjalan s.d. 15 Des" missing');
  assert.ok(fullTextA.includes('*Data berjalan, belum final'), 'Chart partial footnote missing');
  assert.ok(fullTextA.includes('Des: menunggu data pergerakan'), 'Missing "Des: menunggu data pergerakan" note when Dec movements are 0');
  assert.ok(pagesA[0].includes('0,63 /10rb'), 'Strike Rate KPI card must calculate Jan-Nov only (0,63) when Dec movements are pending');
  assert.ok(
    pagesA[2].includes('2026 (Jan-Nov) = 0,63') && !pagesA[2].includes('2026 = 0,68'),
    'Page 3 Section 4 chart subtitle must use consistent Jan-Nov rate (0,63), never mixed 12-month rate (0,68)'
  );
  assert.ok(fullTextA.includes('Denominator pergerakan: 351.800 pergerakan'), 'Movement denominator note missing in PDF');
  assert.ok(!fullTextA.includes('Proyeksi indikatif, bukan realisasi'), 'Indicative projection MUST be hidden when toggle is OFF (default)');
  assert.ok(fullTextA.includes('SPI (Safety Performance Indicator)'), 'SPI definition missing');
  assert.ok(fullTextA.includes('Tidak teridentifikasi / lainnya'), 'Unidentified bucket missing');
  assert.ok(fullTextA.includes('TOTAL KESELURUHAN'), 'Species total row missing');
  assert.ok(fullTextA.includes('Ada Kerusakan (Konf.) (0 terkonfirmasi (24 blm terverifikasi))'), 'Damage legend must report confirmed vs unverified count accurately');
  assert.ok(fullTextA.includes('Belum dapat dihitung'), 'Zero confirmed damage strikes must report Belum dapat dihitung');
  assert.ok(fullTextA.includes('terkonfirmasi 0 dari 24 strike'), 'Confirmation coverage text missing');
  assert.ok(
    fullTextA.includes('Ambang evaluasi: <= 2,60 Dalam ambang, <= 3,00 Waspada, > 3,00 Melampaui batas (Usulan).'),
    'Evaluation threshold metadata missing from PDF callout'
  );
  assert.ok(
    fullTextA.includes('Status: Dalam ambang (status: Usulan)'),
    'Strike Rate KPI card must show Dalam ambang (status: Usulan)'
  );
  assert.ok(
    !fullTextA.includes('Target internal:'),
    'Internal target must be hidden from PDF when showInternalTarget is false (default)'
  );
  assert.ok(fullTextA.includes('Benchmark kontekstual (Kanada), bukan batas ICAO; sumber belum terverifikasi'), 'Canada contextual benchmark disclaimer missing');
  assert.ok(
    fullTextA.includes('Strike Rate adalah rasio agregat periode, bukan probabilitas bahwa penerbangan tertentu mengalami strike.'),
    'Verbatim Strike Rate caveat missing'
  );
  assert.ok(!fullTextA.includes('2.026'), 'CRITICAL: Formatted year "2.026" leaked into PDF!');
  assert.ok(!fullTextA.includes('Bulan berjalan'), 'CRITICAL: Old repeated "Bulan berjalan" cell text found!');
  assert.ok(!fullTextA.includes('Tahun Penuh'), 'Partial YTD report must NEVER say "Tahun Penuh"');
  assert.ok(!fullTextA.includes('Milky Sto...'), 'CRITICAL: Truncated species name found!');
  assert.ok(pagesA[1].includes('0,96') && !pagesA[1].includes('0.96'), 'Strike rate must use Indonesian decimal comma (0,96)');
  assert.ok(pagesA[1].includes('SOEKARNO-HATTA (WIII)'), 'Running header airport name must not be clipped');
  assert.equal(
    artA.dataset.comparisonRows[11].deltaStrikes26vs25,
    null,
    'Partial Dec 2026 must NEVER be directly compared against full Dec 2025'
  );

  // Verify Indicative Projection renders cleanly when explicitly enabled by Admin
  const projConfig = createDefaultExecutiveReportConfig();
  projConfig.monthlyAircraftMovements['2026'] = [...baseConfig.monthlyAircraftMovements['2026']];
  projConfig.showIndicativeProjection = true;
  const artProj = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    officerNip: '20243777',
    asOfDate: new Date('2026-12-15T10:30:00+07:00'),
    patrols: buildSample2026Patrols(true),
    strikes: buildSample2026Strikes(true),
    occurrences: [],
    monthlyDocuments: [],
    manualEntries: manualA,
    config: projConfig,
    includeMultiYearAndSpecies: true,
    lang: 'id'
  });
  const pagesProj = await extractPdfPagesText(artProj.bytes);
  assert.ok(
    pagesProj[0].includes('Proyeksi indikatif, bukan realisasi'),
    'Indicative projection legend label must appear when Admin toggle is ON'
  );

  for (let p = 1; p <= pagesA.length; p++) {
    assert.ok(
      pagesA[p - 1].includes(`Halaman ${p} dari ${pagesA.length}`),
      `Footer "Halaman ${p} dari ${pagesA.length}" missing on page ${p}`
    );
  }
  const lastPageA = pagesA[pagesA.length - 1];
  assert.ok(
    lastPageA.includes('RACHMADITYA') && lastPageA.includes('TOTAL KESELURUHAN'),
    'Sign-off must stay coupled with Species TOTAL KESELURUHAN (never orphaned)'
  );

  // Reconcile single-source numbers
  assert.equal(artA.dataset.summaryCards.totalStrike, 24);
  assert.equal(artA.dataset.subtotalJanNov.strikes, 22);
  assert.equal(artA.dataset.totalYtd.strikes, 24);
  assert.equal(artA.dataset.sec4Subtotals.total2026Ytd.strikes, 24);
  assert.equal(artA.dataset.speciesTotals.strikes2026, 24);
  assert.equal(artA.dataset.speciesTotals.populasi2026, artA.dataset.totalYtd.birds);

  // =========================================================================
  // SCENARIO B: Dec 2026 EMPTY & BERJALAN (asOf = 2026-12-15, unlocked)
  // =========================================================================
  const manualB = buildJanToNovManualEntries();
  manualB[11] = {
    monthIndex: 11,
    monthName: 'Desember',
    year: 2026,
    totalStrike: 0,
    strikeWithDamage: 0,
    strikeNoDamage: 0,
    totalOccurrence: 0,
    totalPatroli: 0,
    totalSatwa: 0,
    notes: ''
  };

  const artB = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    officerNip: '20243777',
    asOfDate: new Date('2026-12-15T10:30:00+07:00'),
    patrols: buildSample2026Patrols(false),
    strikes: buildSample2026Strikes(false),
    occurrences: [],
    monthlyDocuments: [],
    manualEntries: manualB,
    config: baseConfig,
    includeMultiYearAndSpecies: true,
    lang: 'id'
  });

  if (exportDir) fs.writeFileSync(path.join(exportDir, 'scenario_B_dec_empty.pdf'), artB.bytes);
  const pagesB = await extractPdfPagesText(artB.bytes);
  const fullTextB = pagesB.join('\n');
  assert.ok(pagesB.length >= 4 && pagesB.length <= 5, `Expected 4-5 pages for Scenario B, got ${pagesB.length}`);
  assert.ok(fullTextB.includes('Data 1-15 Des 2026, bulan berjalan (belum final)'), 'Single Dec partial note missing in Scenario B');
  assert.ok(!fullTextB.includes('Bulan berjalan'), 'Repeated "Bulan berjalan" leaked in Scenario B');
  assert.ok(!fullTextB.includes('2.026'), 'Formatted year 2.026 leaked in Scenario B');
  assert.ok(!pagesB[2].includes('-100,0%'), 'Empty partial December must not show misleading -100,0% delta');
  assert.ok(
    pagesB[pagesB.length - 1].includes('RACHMADITYA') && pagesB[pagesB.length - 1].includes('TOTAL KESELURUHAN'),
    'Scenario B sign-off must stay coupled with Species TOTAL'
  );

  // =========================================================================
  // SCENARIO C: Dec 2026 FINAL & LOCKED (asOf = 2027-01-05 + locked)
  // =========================================================================
  const lockedConfig = createDefaultExecutiveReportConfig();
  lockedConfig.monthlyAircraftMovements['2026'] = [
    31200, 29400, 32100, 31800, 32500, 31900, 33100, 32800, 31700, 32900, 32400, 33000
  ];
  lockedConfig.monthLocks['2026-12'] = {
    locked: true,
    lockedAt: '2027-01-04T09:00:00Z',
    lockedBy: 'RACHMADITYA'
  };

  const artC = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    officerNip: '20243777',
    asOfDate: new Date('2027-01-05T10:00:00+07:00'),
    patrols: buildSample2026Patrols(true),
    strikes: buildSample2026Strikes(true),
    occurrences: [],
    monthlyDocuments: [],
    manualEntries: manualA,
    config: lockedConfig,
    includeMultiYearAndSpecies: true,
    lang: 'id'
  });

  if (exportDir) fs.writeFileSync(path.join(exportDir, 'scenario_C_dec_final.pdf'), artC.bytes);
  const pagesC = await extractPdfPagesText(artC.bytes);
  const fullTextC = pagesC.join('\n');
  assert.equal(artC.dataset.isYearFinal, true);
  assert.ok(fullTextC.includes('Tahun 2026 (Final)'), 'Should revert cleanly to Tahun 2026 (Final)');
  assert.ok(!fullTextC.includes('belum final'), 'Final report should not carry partial/belum final disclaimer');
  assert.ok(!fullTextC.includes('2.026'), 'Formatted year 2.026 leaked in Scenario C');

  // =========================================================================
  // SCENARIO D: Integrity Check Failure -> Block Final + Admin Draft Watermark
  // =========================================================================
  const brokenDataset = buildExecutiveReportDataset({
    yearNum: 2026,
    asOfDate: new Date('2026-12-15T10:30:00+07:00'),
    patrols: buildSample2026Patrols(true),
    strikes: buildSample2026Strikes(true),
    manualEntries: manualA,
    config: baseConfig,
    lang: 'id'
  });
  // Inject deliberate inconsistency
  const tamperedDataset = {
    ...brokenDataset,
    summaryCards: { ...brokenDataset.summaryCards, totalStrike: 99 }
  };
  tamperedDataset.integrity = validateExecutiveReportDataset(tamperedDataset);
  assert.equal(tamperedDataset.integrity.passed, false, 'Tampered dataset must fail integrity check');

  assert.throws(
    () =>
      generateWildlifeExecutivePdfArtifact({
        selectedYear: '2026',
        officerName: 'Rio Wijayanto',
        dataset: tamperedDataset,
        allowDraftWatermark: false,
        lang: 'id'
      }),
    ExecutivePdfIntegrityError,
    'Final export MUST be blocked when integrity fails'
  );

  const artDraft = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    officerNip: '20243777',
    dataset: tamperedDataset,
    allowDraftWatermark: true,
    lang: 'id'
  });
  if (exportDir) fs.writeFileSync(path.join(exportDir, 'scenario_D_draft_watermark.pdf'), artDraft.bytes);
  const pagesD = await extractPdfPagesText(artDraft.bytes);
  assert.equal(artDraft.isDraftWatermark, true);
  assert.ok(pagesD[0].includes('DRAFT - DATA BELUM KONSISTEN'), 'Draft watermark must appear on PDF');

  console.log('✅ All Executive PDF scenarios & integrity checks PASSED!');
}

void runTests();
