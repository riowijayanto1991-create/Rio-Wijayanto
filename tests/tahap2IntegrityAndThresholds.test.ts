import assert from 'node:assert/strict';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { INITIAL_MONTHLY_DOCUMENTS } from '../src/data/mockData';
import {
  buildStrikeRateThresholdAlert,
  computeUnbackedStrikeMonths,
  createDefaultStrikeRateSettings,
  evaluateStrikeRateCategory,
  normalizeStrikeRateSettings,
  reconcileActiveSourceWithFinalReports
} from '../src/utils/strikeRateEngine';
import {
  buildExecutiveReportDataset,
  createDefaultExecutiveReportConfig,
  STATIC_SEED_DOC_IDS
} from '../src/utils/executiveReportEngine';
import { generateWildlifeExecutivePdfArtifact } from '../src/utils/corporatePdfReport';
import type { ManualMonthlyWSREntry, MonthlyReportDocument, WildlifeStrikeReport } from '../src/types';

async function extractPdfText(bytes: Uint8Array): Promise<string> {
  const loadingTask = getDocument({ data: new Uint8Array(bytes), verbosity: 0 });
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

async function runTests(): Promise<void> {
  console.log('\n======================================================');
  console.log(' TAHAP 2 - SINGLE SOURCE, RECONCILIATION & THRESHOLDS ');
  console.log('======================================================\n');

  // 1. Seed array is empty and any stale Firestore seed docs (even with monthlyBreakdown) are skipped
  assert.equal(INITIAL_MONTHLY_DOCUMENTS.length, 0);
  const seedId = Array.from(STATIC_SEED_DOC_IDS)[0];
  const staleSeedWithBreakdown: MonthlyReportDocument = {
    id: seedId,
    title: 'Seed Doc With Breakdown',
    periodeBulan: 'Februari',
    periodeTahun: 2026,
    kategoriLaporan: 'Laporan Bulanan Lengkap (Comprehensive WHMS)',
    fileName: 'seed.pdf',
    fileType: 'pdf',
    fileMime: 'application/pdf',
    fileSize: 100,
    uploadedAt: '2026-03-01T00:00:00.000Z',
    uploadedBy: 'Seed',
    catatanRingkasan: 'Seed',
    statusVerifikasi: 'Arsip Resmi',
    totalStrikeBulanIni: 99,
    monthlyBreakdown: [
      {
        bulan: 'Februari',
        bulanIndex: 1,
        tahun: 2026,
        periodKey: '2026-02',
        totalStrike: 99,
        strikeWithDamage: 5,
        totalOccurrence: 15,
        totalSatwa: 500,
        sourceSheets: ['Seed']
      }
    ]
  };
  const cleanDs = buildExecutiveReportDataset({
    yearNum: 2026,
    asOfDate: new Date('2026-06-15T10:00:00+07:00'),
    monthlyDocuments: [staleSeedWithBreakdown],
    lang: 'id'
  });
  assert.equal(cleanDs.totalYtd.strikes, 0, 'Static seed doc with monthlyBreakdown must be completely ignored');
  console.log('  ✓ Static seed docs & monthlyBreakdown stubs ignored');

  // 2. Unbacked Strike Months reconciliation & WSR prefill suggestion
  const manualEntries: Record<number, ManualMonthlyWSREntry> = {
    0: {
      monthIndex: 0,
      monthName: 'Januari',
      year: 2026,
      totalStrike: 2,
      strikeWithDamage: 0,
      strikeNoDamage: 2,
      totalOccurrence: 3,
      totalPatroli: 40,
      totalSatwa: 120,
      notes: ''
    },
    2: {
      monthIndex: 2,
      monthName: 'Maret',
      year: 2026,
      totalStrike: 1,
      strikeWithDamage: 0,
      strikeNoDamage: 1,
      totalOccurrence: 2,
      totalPatroli: 40,
      totalSatwa: 90,
      notes: ''
    }
  };
  const oneFinalWsrJan = {
    id: 'wsr-jan-1',
    createdAt: '2026-01-10T08:00:00+07:00',
    hariTanggal: 'Sabtu, 10 Januari 2026',
    statusLaporan: 'Final Report',
    isDraft: false,
    isTestData: false
  } as WildlifeStrikeReport;

  const cfg = createDefaultExecutiveReportConfig();
  cfg.monthlyAircraftMovements['2026'] = new Array(12).fill(30000);

  const dsRec = buildExecutiveReportDataset({
    yearNum: 2026,
    asOfDate: new Date('2026-04-10T10:00:00+07:00'),
    strikes: [oneFinalWsrJan],
    manualEntries,
    config: cfg,
    lang: 'id'
  });

  assert.equal(dsRec.reconciliation.matches, false);
  assert.equal(dsRec.reconciliation.activeSourceCount, 3);
  assert.equal(dsRec.reconciliation.finalWsrCount, 1);
  assert.equal(dsRec.reconciliation.unbackedCount, 2);
  assert.equal(dsRec.reconciliation.unbackedMonths.length, 2);
  assert.equal(dsRec.reconciliation.unbackedMonths[0].monthName, 'Januari');
  assert.equal(dsRec.reconciliation.unbackedMonths[0].unbackedCount, 1);
  assert.equal(dsRec.reconciliation.unbackedMonths[1].monthName, 'Maret');
  assert.equal(dsRec.reconciliation.unbackedMonths[1].suggestedDateIso, '2026-03-15');
  assert.ok(dsRec.reconciliation.unbackedMonths[1].suggestedHariTanggal.includes('Maret 2026'));

  // Cross-month cancellation case (active Jan=1, Mar=0; final Jan=0, Mar=1 => sum equal but month mismatch!)
  const crossMonthUnbacked = computeUnbackedStrikeMonths({
    monthlyRows: [
      { monthIndex: 0, monthName: 'Januari', totalStrike: 1 },
      { monthIndex: 2, monthName: 'Maret', totalStrike: 0 }
    ],
    strikes: [{ ...oneFinalWsrJan, hariTanggal: 'Minggu, 15 Maret 2026', createdAt: '2026-03-15T08:00:00+07:00' }],
    yearNum: 2026
  });
  const crossRec = reconcileActiveSourceWithFinalReports({
    activeSourceCount: 1,
    activeSourceType: 'manual',
    finalWsrCount: 1,
    periodLabel: '2026 YTD',
    unbackedMonths: crossMonthUnbacked,
    lang: 'id'
  });
  assert.equal(crossRec.matches, false, 'Month-level unbacked strike must fail reconciliation even if totals match');
  console.log('  ✓ Per-month WSR reconciliation & suggested prefill date verified');

  // 3. Threshold boundaries & 2-decimal half-up rounding
  const def = createDefaultStrikeRateSettings();

  // Pending movements -> gray neutral
  const pendingEval = evaluateStrikeRateCategory(null, def, 'id');
  assert.equal(pendingEval.tone, 'neutral');
  assert.equal(pendingEval.categoryCode, 'PENDING_MOVEMENTS');
  assert.equal(pendingEval.label, 'Menunggu data pergerakan');

  // 2.60 & 2.604 -> round to 2.60 -> Dalam ambang
  assert.equal(evaluateStrikeRateCategory(2.6, def, 'id').categoryCode, 'WITHIN_THRESHOLD');
  assert.equal(evaluateStrikeRateCategory(2.604, def, 'id').categoryCode, 'WITHIN_THRESHOLD');

  // 2.605 -> round to 2.61 -> Waspada (notify HEAD)
  const boundaryCaution = evaluateStrikeRateCategory(2.605, def, 'id');
  assert.equal(boundaryCaution.roundedRate, 2.61);
  assert.equal(boundaryCaution.categoryCode, 'CAUTION');
  assert.equal(boundaryCaution.tone, 'warning');
  assert.deepEqual(boundaryCaution.notifyTargets, ['HEAD']);
  assert.equal(boundaryCaution.label, 'Waspada (status: Usulan)');

  const cautionAlert = buildStrikeRateThresholdAlert({
    evaluation: boundaryCaution,
    strikeRateDisplay: '2,61',
    periodLabel: '2026 YTD',
    settings: def,
    lang: 'id'
  });
  assert.ok(cautionAlert && cautionAlert.audience.includes('HEAD') && !cautionAlert.audience.includes('ADMIN'));

  // 3.00 & 3.004 -> round to 3.00 -> Waspada
  assert.equal(evaluateStrikeRateCategory(3.0, def, 'id').categoryCode, 'CAUTION');
  assert.equal(evaluateStrikeRateCategory(3.004, def, 'id').categoryCode, 'CAUTION');

  // 3.005 -> round to 3.01 -> Melampaui batas (notify HEAD + ADMIN)
  const boundaryCrit = evaluateStrikeRateCategory(3.005, def, 'id');
  assert.equal(boundaryCrit.roundedRate, 3.01);
  assert.equal(boundaryCrit.categoryCode, 'EXCEEDS_LIMIT');
  assert.equal(boundaryCrit.tone, 'critical');
  assert.deepEqual(boundaryCrit.notifyTargets, ['HEAD', 'ADMIN']);

  const critAlert = buildStrikeRateThresholdAlert({
    evaluation: boundaryCrit,
    strikeRateDisplay: '3,01',
    periodLabel: '2026 YTD',
    settings: def,
    lang: 'id'
  });
  assert.ok(critAlert && critAlert.audience.includes('HEAD') && critAlert.audience.includes('ADMIN'));

  // Disahkan status removes "(status: Usulan)" suffix
  const ratifiedSettings = normalizeStrikeRateSettings({
    ...def,
    evaluationCategories: {
      ...def.evaluationCategories,
      status: 'Disahkan',
      documentNumber: 'SK-WHU/2026/05',
      effectiveDate: '2026-02-01'
    }
  });
  const ratifiedEval = evaluateStrikeRateCategory(3.25, ratifiedSettings, 'id');
  assert.equal(ratifiedEval.isRatified, true);
  assert.equal(ratifiedEval.label, 'Melampaui batas');

  // Legacy pre-Tahap-2 placeholder auto-migrates to 2.60 / 3.00 / Usulan
  const migrated = normalizeStrikeRateSettings({
    evaluationCategories: {
      terkendaliMax: null,
      warningMax: null,
      criticalReviewMin: null,
      statusLabel: 'Belum disahkan manajemen'
    }
  });
  assert.equal(migrated.evaluationCategories.terkendaliMax, 2.6);
  assert.equal(migrated.evaluationCategories.warningMax, 3.0);
  assert.equal(migrated.evaluationCategories.status, 'Usulan');
  console.log('  ✓ Threshold boundaries (2.60 / 3.00), 2-decimal rounding, alerts & legacy migration verified');

  // 4. PDF reflects: 3-state damage phrasing, unbacked WSR split line, and showInternalTarget toggle
  const pdfHiddenTarget = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    dataset: dsRec,
    config: cfg,
    lang: 'id'
  });
  const textHidden = await extractPdfText(pdfHiddenTarget.bytes);
  assert.ok(textHidden.includes('3 tanpa damage, 0 blm terkonfirmasi') === false);
  assert.ok(textHidden.includes('0 tanpa damage, 3 blm terkonfirmasi'), '0 damaging & 3 unknown must display exact 3-state phrasing');
  assert.ok(textHidden.includes('Strike ber-WSR Final = 1 | Strike input manual (belum ber-WSR) = 2'), 'Unbacked split must appear in PDF');
  assert.ok(!textHidden.includes('Target internal:'), 'Internal target must stay hidden when showInternalTarget=false');

  const cfgShowTarget = createDefaultExecutiveReportConfig();
  cfgShowTarget.monthlyAircraftMovements['2026'] = new Array(12).fill(30000);
  cfgShowTarget.strikeRateSettings = {
    ...ratifiedSettings,
    showInternalTarget: true
  };
  const dsShownTarget = buildExecutiveReportDataset({
    yearNum: 2026,
    asOfDate: new Date('2026-04-10T10:00:00+07:00'),
    strikes: [oneFinalWsrJan],
    manualEntries,
    config: cfgShowTarget,
    lang: 'id'
  });
  const pdfShownTarget = generateWildlifeExecutivePdfArtifact({
    selectedYear: '2026',
    officerName: 'Rio Wijayanto',
    dataset: dsShownTarget,
    config: cfgShowTarget,
    lang: 'id'
  });
  const textShown = await extractPdfText(pdfShownTarget.bytes);
  assert.ok(textShown.includes('Target internal: <= 1,00 per 10.000 pergerakan'), 'Internal target must render when showInternalTarget=true');
  assert.ok(textShown.includes('Dok: SK-WHU/2026/05, Berlaku: 2026-02-01'), 'Ratification document metadata must render in PDF');
  console.log('  ✓ PDF 3-state damage text, WSR split notice, and showInternalTarget toggle verified\n');
}

runTests().catch((err) => {
  console.error('❌ Tahap 2 integrity & threshold test failed:', err);
  process.exit(1);
});
