import assert from 'node:assert/strict';
import { jsPDF } from 'jspdf';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { cloneDefaultRegulationsSeed } from '../src/config/defaultRegulationsSeed';
import {
  answerRegulationQuestion,
  buildWarningsForRegulations,
  NOT_FOUND_MESSAGE,
  processRegulationPdfBuffer,
  REGULATION_DISCLAIMER_ID,
  searchRegulationChunksLocal,
  UNUPLOADED_DOC_MESSAGE,
  verifyAndSanitizeAiCitations
} from '../server/services/regulationLibraryService';
import { buildOccurrencePdfDocument, buildStrikePdfDocument } from '../src/utils/pdfExport';
import type { OccurrenceReport, WildlifeStrikeReport } from '../src/types';
import type { RegulationChunk, RegulationDoc, SelectedRegulationRef } from '../src/types/regulations';

function buildSamplePdfBuffer(pagesText: string[]): Buffer {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  pagesText.forEach((pageContent, idx) => {
    if (idx > 0) doc.addPage();
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    const lines = pageContent.split('\n');
    let y = 20;
    for (const line of lines) {
      doc.text(line, 15, y);
      y += 7;
    }
  });
  const ab = doc.output('arraybuffer') as ArrayBuffer;
  return Buffer.from(new Uint8Array(ab));
}

async function extractTextFromJsPdf(doc: any): Promise<string> {
  const ab = doc.output('arraybuffer') as ArrayBuffer;
  const loadingTask = getDocument({ data: new Uint8Array(ab), verbosity: 0 });
  const pdf = await loadingTask.promise;
  const pages: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    pages.push(
      content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean)
        .join(' ')
    );
  }
  await loadingTask.destroy();
  return pages.join('\n');
}

function makeSampleOccurrence(dasarRujukan?: SelectedRegulationRef[]): OccurrenceReport {
  return {
    id: 'whr-reg-test-1',
    reportNumber: 'WHU/WHR/2026/12/0099',
    createdAt: '2026-12-10T10:20:00+07:00',
    hariTanggal: 'Kamis, 10 Desember 2026',
    waktuKejadian: '10:15',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'Petugas Uji',
    lokasi: 'Taxiway NP3',
    runwayTaxiwayArea: 'RWY 07L/25R',
    gridLocation: 'D6',
    jenisOccurrence: 'Kemunculan Kawanan Satwa',
    kronologi: 'Terpantau burung melintas di sekitar runway strip.',
    jenisSatwa: 'Blekok Sawah (Ardeola speciosa)',
    jumlahSatwa: 5,
    kondisiSatwa: 'Hidup',
    aktivitasPergerakan: 'Terbang rendah',
    cuaca: 'Cerah',
    suhu: '31 C',
    visibility: '10 km',
    kondisiRunwayTaxiway: 'Kering',
    aktivitasPergerakanPesawat: 'Sedang',
    jenisPotensiHazard: 'Potensi Bird Strike',
    potensiDampakOperasi: 'Sedang',
    tindakan: {
      deteksiMonitoring: 'Pantauan visual',
      mobileDispersal: 'Patroli kendaraan',
      auditoryVisualDeterrent: 'Sirine',
      koordinasi: 'ATC',
      tindakanLainnya: '-'
    },
    hasilPenanganan: 'Terkendali',
    status: 'Selesai',
    rekomendasiMitigasi: ['Monitoring lanjutan'],
    fotoVideoAda: false,
    keteranganDokumentasi: '-',
    ...(dasarRujukan ? { dasarRujukan } : {})
  };
}

function makeSampleStrike(dasarRujukan?: SelectedRegulationRef[]): WildlifeStrikeReport {
  return {
    id: 'wsr-reg-test-1',
    reportNumber: 'WHU/WSR/2026/12/0099',
    createdAt: '2026-12-10T11:30:00+07:00',
    hariTanggal: 'Kamis, 10 Desember 2026',
    waktuKejadian: '11:20',
    pleton: 'Pleton Alpha',
    dinas: 'Dinas Pagi (08:00 - 20:00)',
    pod: 'Petugas Uji',
    lokasi: 'Runway 07L',
    runwayTaxiway: 'RWY 07L/25R',
    gridLocation: 'C5',
    sumberInformasi: 'ATC',
    flightNumber: 'GA-102',
    operatorAirline: 'Garuda Indonesia',
    aircraftType: 'B737-800',
    registration: 'PK-GNA',
    origin: 'CGK',
    destination: 'SUB',
    posisiPesawat: 'Take-off',
    fasePenerbangan: 'Take-off roll',
    bagianPesawatTerdampak: 'Radome',
    indikasiKerusakan: 'Tidak ada',
    damageStatus: 'No Damage',
    damageConfirmationSource: 'Organisasi Perawatan',
    damageConfirmationDate: '2026-12-10',
    damageConfirmationNote: 'Ramp check nihil penyok',
    bagianKerusakan: 'Nihil',
    dampakPenerbangan: 'Nihil',
    keteranganDampak: 'Nihil',
    jenisWildlife: 'Layang-layang (Hirundo tahitica)',
    jumlahWildlife: 1,
    identifikasi: 'Teridentifikasi',
    kondisiWildlife: 'Carcass/Sisa',
    kronologiStrike: 'Temuan carcass di runway.',
    tindakanUnit: {
      penerimaanInformasi: 'ATC',
      verifikasiLokasi: 'Runway 07L',
      pengumpulanEvidence: 'Sampel diamankan',
      pengamananPembersihan: 'Runway bersih',
      dispersalPengendalian: 'Patroli',
      koordinasi: 'AMC & Teknik',
      dokumentasi: 'Foto tersedia'
    },
    investigasiAwal: {
      spesies: 'Hirundo tahitica',
      lokasiHotspot: 'RWY 07L',
      kondisiHabitat: 'Rumput pendek',
      potensiAttractant: 'Serangga',
      polaFlyway: 'Timur-Barat',
      indikasiPenyebab: 'Berburu serangga'
    },
    mitigasi: ['Patroli'],
    rekomendasi: 'Lanjutkan patroli rutin',
    evidence: {
      fotoSatwaCarcass: false,
      fotoLokasi: false,
      fotoKerusakan: false,
      video: false,
      evidenceLain: ''
    },
    fotos: [],
    keteranganDokumentasi: '-',
    statusLaporan: 'Final Report',
    tindakLanjut: true,
    keteranganStatus: 'Selesai',
    ...(dasarRujukan ? { dasarRujukan } : {})
  };
}

async function main() {
  console.log('Running Pustaka Regulasi verification suite...');

  // 1. Seed catalog defaults verification (25 entries, all 'Perlu dicek', unverified, edisi 4 -> 5)
  const seedDocs = cloneDefaultRegulationsSeed();
  assert.ok(seedDocs.length >= 25, `Expected at least 25 seed docs, got ${seedDocs.length}`);
  for (const d of seedDocs) {
    assert.equal(d.status, 'Perlu dicek', `Seed ${d.id} must initialize as 'Perlu dicek'`);
    assert.equal(d.diverifikasiOleh, '', `Seed ${d.id} must have empty diverifikasiOleh`);
    assert.equal(d.tanggalVerifikasi, '', `Seed ${d.id} must have empty tanggalVerifikasi`);
    assert.equal(d.textStatus, 'Belum diunggah', `Seed ${d.id} must start without uploaded text`);
  }
  const ed4 = seedDocs.find((d) => d.id === 'reg-icao-doc-9137-p3-ed4');
  assert.ok(ed4 && ed4.digantikanOlehId === 'reg-icao-doc-9137-p3-ed5', 'Doc 9137 4th Ed should reference 5th Ed');

  // 2. Real PDF buffer extraction per page -> bab/pasal chunks & SHA-256 hash
  const baseUuDoc = seedDocs.find((d) => d.id === 'reg-uu-32-2024-konservasi');
  assert.ok(baseUuDoc, 'Seed must contain reg-uu-32-2024-konservasi');
  const uuDoc: RegulationDoc = {
    ...baseUuDoc,
    status: 'Berlaku',
    textStatus: 'Tersedia',
    tanggalVerifikasi: new Date().toISOString()
  };
  const samplePdf = buildSamplePdfBuffer([
    'BAB II PERLINDUNGAN SATWA LIAR\nPasal 21\nSetiap orang dilarang menangkap atau membunuh satwa yang dilindungi dalam keadaan hidup atau mati.\nPengendalian darurat keselamatan penerbangan wajib berkoordinasi dengan otoritas konservasi.',
    'BAB III PENGAWASAN\nPasal 30\nEvaluasi berkala wajib mendokumentasikan alasan teknis dan izin otoritas berwenang.'
  ]);

  const extracted = await processRegulationPdfBuffer({
    pdfBuffer: samplePdf,
    reg: uuDoc,
    allowOcrFallback: false
  });
  assert.equal(extracted.totalPages, 2);
  assert.equal(extracted.textQuality, 'Teks Native');
  assert.ok(extracted.hashBerkas.length === 64, 'SHA-256 hash should be 64 hex chars');
  assert.ok(extracted.chunks.length >= 2, 'Expected chunks across pages');
  assert.ok(extracted.chunks.some((c) => c.pageNumber === 1 && c.clauseRefs.some((r) => /Pasal 21/i.test(r))));
  assert.ok(extracted.chunks.some((c) => c.pageNumber === 2 && c.clauseRefs.some((r) => /Pasal 30/i.test(r))));

  // 3. Programmatic citation verification & licensed 2-sentence snippet cap
  const icaoDoc: RegulationDoc = {
    ...seedDocs.find((d) => d.id === 'reg-icao-doc-9137-p3-ed5')!,
    status: 'Perlu dicek',
    textStatus: 'Tersedia',
    isLicensedDoc: true
  };
  const icaoChunks: RegulationChunk[] = [
    {
      id: `${icaoDoc.id}__p14__c0`,
      regId: icaoDoc.id,
      judulResmi: icaoDoc.judulResmi,
      nomor: icaoDoc.nomor,
      tahun: icaoDoc.tahun,
      edisiAmandemen: icaoDoc.edisiAmandemen,
      jenis: icaoDoc.jenis,
      relevansi: icaoDoc.relevansi,
      status: icaoDoc.status,
      pageNumber: 14,
      chunkIndex: 0,
      sectionTitle: 'Chapter 4 Wildlife Strike Reporting',
      clauseRefs: ['Chapter 4', '4.2.1'],
      text: 'Chapter 4 Section 4.2.1 states that all wildlife strikes should be reported using standardized strike forms. The aerodrome operator shall maintain occurrence logs.',
      charCount: 162,
      textQuality: 'Teks Native',
      isLicensedDoc: true,
      createdAt: new Date().toISOString()
    }
  ];

  const allDocs: RegulationDoc[] = seedDocs.map((d) => {
    if (d.id === uuDoc.id) return uuDoc;
    if (d.id === icaoDoc.id) return icaoDoc;
    return d;
  });
  const allChunks: RegulationChunk[] = [...extracted.chunks, ...icaoChunks];

  // Search check
  const hits = searchRegulationChunksLocal({
    query: 'satwa dilindungi keselamatan penerbangan',
    chunks: allChunks,
    regulations: allDocs
  });
  assert.ok(hits.length >= 1 && hits[0].chunk.regId === uuDoc.id, 'Keyword search must rank UU 32/2024 chunk');

  // Verify programmatic citation validator strips fabricated clause numbers and caps licensed quotes to 2 sentences
  const regMap = new Map(allDocs.map((d) => [d.id, d]));
  const verifiedCits = verifyAndSanitizeAiCitations(
    [
      {
        regId: icaoDoc.id,
        babPasal: 'Pasal 999 Fiktif', // NOT present in chunk!
        halaman: 14,
        quoteSnippet: 'Kalimat satu. Kalimat dua. Kalimat ketiga harus dipotong pada dokumen berlisensi.'
      },
      {
        regId: 'reg-does-not-exist',
        babPasal: 'Pasal 1',
        halaman: 1
      }
    ],
    allChunks,
    regMap
  );
  assert.equal(verifiedCits.length, 1, 'Non-existent citation must be dropped');
  assert.notEqual(verifiedCits[0].babPasal, 'Pasal 999 Fiktif', 'Fabricated clause ref must be stripped');
  assert.equal(verifiedCits[0].edisiAmandemen, icaoDoc.edisiAmandemen);
  assert.equal(verifiedCits[0].halaman, 14);
  assert.ok(!verifiedCits[0].quoteSnippet?.includes('Kalimat ketiga'), 'Licensed quote must cap at <=2 sentences');

  // 4. Deterministic Gate A: Unuploaded catalog doc
  const unuploadedAnswer = await answerRegulationQuestion({
    question: 'Apa isi ICAO Doc 9332 tentang pelaporan IBIS?',
    regulations: allDocs,
    chunks: allChunks
  });
  assert.equal(unuploadedAnswer.outcome, 'UNUPLOADED_TEXT');
  assert.equal(unuploadedAnswer.answer, UNUPLOADED_DOC_MESSAGE);
  assert.equal(unuploadedAnswer.citations.length, 0);
  assert.equal(unuploadedAnswer.disclaimer, REGULATION_DISCLAIMER_ID);

  // 5. Deterministic Gate B: Completely unknown topic -> "Tidak ditemukan di pustaka."
  const notFoundAnswer = await answerRegulationQuestion({
    question: 'Apa aturan tarif parkir sepeda motor di luar terminal kota?',
    regulations: allDocs,
    chunks: allChunks
  });
  assert.equal(notFoundAnswer.outcome, 'NOT_FOUND');
  assert.equal(notFoundAnswer.answer, NOT_FOUND_MESSAGE);
  assert.equal(notFoundAnswer.citations.length, 0);

  // 6. Anti-hallucination trick test: asking for fabricated clause number on uploaded doc
  const trickAnswer = await answerRegulationQuestion({
    question: 'Apa bunyi Pasal 999 dalam UU 32 Tahun 2024 tentang satwa dilindungi?',
    regulations: allDocs,
    chunks: allChunks
  });
  assert.equal(trickAnswer.outcome, 'NOT_FOUND');
  assert.ok(trickAnswer.answer.startsWith('Tidak ditemukan di pustaka'), 'Missing clause must return NOT_FOUND gate');

  // 7. Warning generation checks: Perlu dicek, Diubah, Dicabut, Stale verification
  const oldDate = new Date(Date.now() - 18 * 30.4375 * 24 * 60 * 60 * 1000).toISOString();
  const warningDocs: RegulationDoc[] = [
    { ...seedDocs[0], id: 'w-check', status: 'Perlu dicek' },
    { ...seedDocs[1], id: 'w-changed', status: 'Diubah', digantikanOleh: 'Regulasi Baru' },
    { ...seedDocs[2], id: 'w-revoked', status: 'Dicabut', digantikanOleh: 'Doc 9137 5th Ed' },
    { ...seedDocs[3], id: 'w-stale', status: 'Berlaku', tanggalVerifikasi: oldDate }
  ];
  const warnings = buildWarningsForRegulations(warningDocs, 12);
  assert.ok(warnings.some((w) => w.reason === 'PERLU_DICEK'));
  assert.ok(warnings.some((w) => w.reason === 'DIUBAH'));
  assert.ok(warnings.some((w) => w.reason === 'DICABUT'));
  assert.ok(warnings.some((w) => w.reason === 'KADALUWARSA_VERIFIKASI'));

  // 8. Detail PDF Export "DAFTAR PUSTAKA" strict scoping (only selected dasarRujukan, nothing if empty)
  const selectedRef: SelectedRegulationRef = {
    regId: uuDoc.id,
    judulResmi: uuDoc.judulResmi,
    nomor: uuDoc.nomor,
    tahun: uuDoc.tahun,
    edisiAmandemen: uuDoc.edisiAmandemen,
    jenis: uuDoc.jenis,
    status: uuDoc.status
  };

  const whrNoRefsRes = await buildOccurrencePdfDocument(
    makeSampleOccurrence(),
    'WHU/WHR/2026/12/0099',
    '2026-12-10T10:20:00+07:00',
    'id'
  );
  const whrNoRefsText = await extractTextFromJsPdf(whrNoRefsRes.doc);
  assert.ok(!whrNoRefsText.includes('DAFTAR PUSTAKA'), 'WHR PDF without dasarRujukan must omit Daftar Pustaka');

  const whrWithRefsRes = await buildOccurrencePdfDocument(
    makeSampleOccurrence([selectedRef]),
    'WHU/WHR/2026/12/0099',
    '2026-12-10T10:20:00+07:00',
    'id'
  );
  const whrWithRefsText = await extractTextFromJsPdf(whrWithRefsRes.doc);
  assert.ok(whrWithRefsText.includes('DAFTAR PUSTAKA'), 'WHR PDF with dasarRujukan must include Daftar Pustaka');
  assert.ok(whrWithRefsText.includes('UU No. 32 Tahun 2024'), 'WHR PDF must include selected ref');
  assert.ok(!whrWithRefsText.includes('Doc 9332'), 'WHR PDF must NOT include unselected catalog docs');

  const wsrNoRefsRes = await buildStrikePdfDocument(
    makeSampleStrike(),
    'WHU/WSR/2026/12/0099',
    '2026-12-10T11:30:00+07:00',
    'id'
  );
  const wsrNoRefsText = await extractTextFromJsPdf(wsrNoRefsRes.doc);
  assert.ok(!wsrNoRefsText.includes('DAFTAR PUSTAKA'), 'WSR PDF without dasarRujukan must omit Daftar Pustaka');

  const wsrWithRefsRes = await buildStrikePdfDocument(
    makeSampleStrike([selectedRef]),
    'WHU/WSR/2026/12/0099',
    '2026-12-10T11:30:00+07:00',
    'id'
  );
  const wsrWithRefsText = await extractTextFromJsPdf(wsrWithRefsRes.doc);
  assert.ok(wsrWithRefsText.includes('DAFTAR PUSTAKA'), 'WSR PDF with dasarRujukan must include Daftar Pustaka');
  assert.ok(wsrWithRefsText.includes('UU No. 32 Tahun 2024'), 'WSR PDF must include selected ref');
  assert.ok(!wsrWithRefsText.includes('Doc 9332'), 'WSR PDF must NOT include unselected catalog docs');

  // 9. Express HTTP routes verification (401 unauthenticated, 200 with client-supplied catalog & chunks)
  const express = (await import('express')).default;
  const http = await import('node:http');
  const { regulationRouter } = await import('../server/routes/regulationRoutes');
  const { authenticate } = await import('../server/security/authMiddleware');

  const unauthApp = express();
  unauthApp.use(express.json({ limit: '5mb' }));
  unauthApp.use(authenticate);
  unauthApp.use('/api/regulations', regulationRouter);

  const authApp = express();
  authApp.use(express.json({ limit: '5mb' }));
  authApp.use((req: any, _res, next) => {
    req.user = {
      id: 'test-admin-uid',
      email: 'riowijayanto1991@gmail.com',
      fullName: 'Administrator Uji',
      role: 'SuperAdmin',
      assignedAirports: ['*'],
      isActive: true
    };
    req.sessionToken = 'test-token';
    next();
  });
  authApp.use('/api/regulations', regulationRouter);

  const unauthServer = http.createServer(unauthApp);
  const authServer = http.createServer(authApp);
  await new Promise<void>((resolve) => unauthServer.listen(0, '127.0.0.1', () => resolve()));
  await new Promise<void>((resolve) => authServer.listen(0, '127.0.0.1', () => resolve()));

  try {
    const unauthAddr = unauthServer.address() as { port: number };
    const authAddr = authServer.address() as { port: number };
    const unauthBase = `http://127.0.0.1:${unauthAddr.port}`;
    const authBase = `http://127.0.0.1:${authAddr.port}`;

    const unauthAskRes = await fetch(`${unauthBase}/api/regulations/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ question: 'Apa isi ICAO Doc 9332?' })
    });
    assert.equal(unauthAskRes.status, 401, 'Unauthenticated POST /api/regulations/ask must return HTTP 401');

    const askUnuploadedRes = await fetch(`${authBase}/api/regulations/ask`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        question: 'Apa isi ICAO Doc 9332 tentang pelaporan IBIS?',
        regulations: allDocs,
        chunks: allChunks,
        staleVerificationMonths: 12
      })
    });
    assert.equal(askUnuploadedRes.status, 200, 'Authenticated POST /api/regulations/ask with client catalog must succeed (200)');
    const askUnuploadedBody = (await askUnuploadedRes.json()) as { outcome: string; answer: string };
    assert.equal(askUnuploadedBody.outcome, 'UNUPLOADED_TEXT');
    assert.equal(askUnuploadedBody.answer, UNUPLOADED_DOC_MESSAGE);

    const searchRes = await fetch(`${authBase}/api/regulations/search`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query: 'satwa dilindungi keselamatan penerbangan',
        regulations: allDocs,
        chunks: allChunks
      })
    });
    assert.equal(searchRes.status, 200, 'Authenticated POST /api/regulations/search with client catalog must succeed (200)');
    const searchBody = (await searchRes.json()) as { totalChunkHits: number };
    assert.ok(searchBody.totalChunkHits >= 1, 'HTTP search should return grounded chunk hits');
  } finally {
    await new Promise<void>((resolve) => unauthServer.close(() => resolve()));
    await new Promise<void>((resolve) => authServer.close(() => resolve()));
  }

  console.log('ALL PUSTAKA REGULASI TESTS PASSED.');
}

main().catch((err) => {
  console.error('Pustaka Regulasi test suite FAILED:', err);
  process.exit(1);
});
