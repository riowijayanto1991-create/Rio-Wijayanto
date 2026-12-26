import assert from 'node:assert/strict';
import {
  computeStrikeRateMetrics,
  createDefaultStrikeRateSettings,
  DEFAULT_DAMAGING_CATEGORIES,
  DEFAULT_MOVEMENT_SOURCE,
  evaluateStrikeRateCategory,
  filterFinalStrikeReportsForPeriod,
  hasMonthlyMovementsBreakdown,
  hasRequiredDamageConfirmation,
  isCategoryConsideredDamaging,
  PERIOD_NO_MONTHLY_BREAKDOWN_LABEL,
  reconcileActiveSourceWithFinalReports,
  resolveMonthlyMovementDetail,
  resolvePeriodMovementFallback,
  resolveStrikeDamageCategory,
  STRIKE_RATE_CAVEAT_ID,
  CANADA_BENCHMARK_DISCLAIMER_ID
} from '../src/utils/strikeRateEngine';
import {
  buildExecutiveReportDataset,
  createDefaultExecutiveReportConfig
} from '../src/utils/executiveReportEngine';
import { compileMultiYearWildlifeMetrics } from '../src/utils/wildlifeAnalyticsCalculator';
import { ManualMonthlyWSREntry, WildlifeStrikeReport } from '../src/types';

console.log('Running Strike Rate & Strike Damage Rate Engine unit tests...');

// 1. Exact prompt test fixture ONLY (NOT seeded into app data):
//    36 strikes / 329.323 movements = 1,09
//    4 damaging strikes / 329.323 movements = 0,12
{
  const metrics = computeStrikeRateMetrics({
    totalStrikes: 36,
    damagingStrikes: 4,
    confirmedNoDamageStrikes: 32,
    damageUnknownStrikes: 0,
    aircraftMovements: 329323,
    lang: 'id'
  });
  assert.equal(metrics.strikeRateDisplay, '1,09', '36 / 329.323 * 10.000 must format as 1,09');
  assert.equal(metrics.strikeDamageRateDisplay, '0,12', '4 / 329.323 * 10.000 must format as 0,12');
  assert.equal(metrics.damagePercentageDisplay, '11,11%', '4 / 36 * 100% must format as 11,11%');
  assert.equal(metrics.confirmationCoverageText, 'terkonfirmasi 36 dari 36 strike');
  assert.equal(metrics.isDamageUncalculable, false);
  assert.equal(metrics.isDamageIncomplete, false);
}

// 2. Zero or missing aircraft movements -> "—" (never divide by zero)
{
  const zeroMov = computeStrikeRateMetrics({
    totalStrikes: 10,
    damagingStrikes: 2,
    confirmedNoDamageStrikes: 8,
    aircraftMovements: 0,
    lang: 'id'
  });
  assert.equal(zeroMov.strikeRateRaw, null);
  assert.equal(zeroMov.strikeRateDisplay, '—');
  assert.equal(zeroMov.strikeDamageRateRaw, null);
  assert.equal(zeroMov.strikeDamageRateDisplay, '—');
}

// 3. Legacy report without explicit damageStatus resolves to Damage Unknown WITHOUT mutating input
{
  const legacyReport = {
    id: 'legacy-1',
    reportNumber: 'WSR/CGK/2025/001',
    createdAt: '2025-06-15T10:00:00Z',
    hariTanggal: 'Minggu, 15 Juni 2025',
    waktuKejadian: '10:00',
    pleton: 'Pleton Alpha' as const,
    dinas: 'Dinas Pagi (08:00 - 20:00)' as const,
    pod: 'Petugas A',
    lokasi: 'RWY 07R',
    runwayTaxiway: 'RWY 07R',
    sumberInformasi: 'ATC' as const,
    operatorAirline: 'Airline X',
    flightNumber: 'AX-100',
    aircraftType: 'B737-800',
    registration: 'PK-XXX',
    origin: 'SUB',
    destination: 'CGK',
    posisiPesawat: 'Final',
    jenisWildlife: 'Kuntul Kerbau',
    jumlahWildlife: 1,
    identifikasi: 'Teridentifikasi' as const,
    kondisiWildlife: 'Mati' as const,
    kronologiStrike: 'Test legacy',
    fasePenerbangan: 'Approach' as const,
    bagianPesawatTerdampak: 'Radome',
    indikasiKerusakan: 'Tidak ada' as const,
    bagianKerusakan: '',
    dampakPenerbangan: '',
    keteranganDampak: '',
    tindakanUnit: {
      penerimaanInformasi: '',
      verifikasiLokasi: '',
      pengumpulanEvidence: '',
      pengamananPembersihan: '',
      dispersalPengendalian: '',
      koordinasi: '',
      dokumentasi: ''
    },
    investigasiAwal: {
      spesies: '',
      lokasiHotspot: '',
      kondisiHabitat: '',
      potensiAttractant: '',
      polaFlyway: '',
      indikasiPenyebab: ''
    },
    mitigasi: [],
    rekomendasi: '',
    evidence: {
      fotoSatwaCarcass: false,
      fotoLokasi: false,
      fotoKerusakan: false,
      video: false,
      evidenceLain: ''
    },
    statusLaporan: 'Final Report' as const,
    tindakLanjut: false,
    keteranganStatus: ''
  } satisfies WildlifeStrikeReport;

  const snapshot = JSON.stringify(legacyReport);
  const resolved = resolveStrikeDamageCategory(legacyReport);
  assert.equal(resolved, 'Damage Unknown', 'Legacy report without damageStatus must resolve to Damage Unknown');
  assert.equal(JSON.stringify(legacyReport), snapshot, 'Legacy report object must never be mutated');

  // Confirmation rules for non-unknown statuses
  assert.equal(hasRequiredDamageConfirmation({ damageStatus: 'Damage Unknown' }), true);
  assert.equal(
    hasRequiredDamageConfirmation({
      damageStatus: 'No Damage',
      damageConfirmationSource: '',
      damageConfirmationDate: '',
      damageConfirmationNote: ''
    }),
    false
  );
  assert.equal(
    hasRequiredDamageConfirmation({
      damageStatus: 'Minor Damage',
      damageConfirmationSource: 'Organisasi Perawatan',
      damageConfirmationDate: '2026-04-12',
      damageConfirmationNote: 'Engineering release #882'
    }),
    true
  );
}

// 4. Confirmation coverage rules:
//    X = 0 of N -> "Belum dapat dihitung" (never "0,00")
//    0 < X < N -> lower bound "≥ [value] (belum lengkap)" + "terkonfirmasi X dari N strike"
{
  const noneConfirmed = computeStrikeRateMetrics({
    totalStrikes: 24,
    damagingStrikes: 0,
    confirmedNoDamageStrikes: 0,
    aircraftMovements: 300000,
    lang: 'id'
  });
  assert.equal(noneConfirmed.isDamageUncalculable, true);
  assert.equal(noneConfirmed.strikeDamageRateDisplay, 'Belum dapat dihitung');
  assert.notEqual(noneConfirmed.strikeDamageRateDisplay, '0,00');
  assert.equal(noneConfirmed.damagePercentageDisplay, 'Belum dapat dihitung');
  assert.equal(noneConfirmed.confirmationCoverageText, 'terkonfirmasi 0 dari 24 strike');

  const partialConfirmed = computeStrikeRateMetrics({
    totalStrikes: 10,
    damagingStrikes: 2,
    confirmedNoDamageStrikes: 3,
    aircraftMovements: 100000,
    lang: 'id'
  });
  assert.equal(partialConfirmed.isDamageIncomplete, true);
  assert.equal(partialConfirmed.strikeDamageRateDisplay, '≥ 0,20 (belum lengkap)');
  assert.equal(partialConfirmed.damagePercentageDisplay, '≥ 20,00% (belum lengkap)');
  assert.equal(partialConfirmed.confirmationCoverageText, 'terkonfirmasi 5 dari 10 strike');
}

// 5. Aircraft movements Kedatangan + Keberangkatan = Total + "tanpa rincian bulan" fallback
{
  const cfg = createDefaultExecutiveReportConfig();
  cfg.monthlyMovementDetails = { ...(cfg.monthlyMovementDetails || {}), '2026': [] };
  cfg.monthlyMovementDetails['2026'][0] = {
    arrivals: 16100,
    departures: 15900,
    total: 0, // computed automatically from arrivals + departures
    source: DEFAULT_MOVEMENT_SOURCE
  };
  const m0 = resolveMonthlyMovementDetail(cfg, '2026', 0);
  assert.equal(m0.total, 32000, 'Kedatangan + Keberangkatan must sum to Total');
  assert.equal(m0.source, 'Data Management–AOCC, Key Facts');
  assert.equal(hasMonthlyMovementsBreakdown(cfg, '2026'), true);

  // Period-only total without monthly breakdown
  const periodOnlyCfg = createDefaultExecutiveReportConfig();
  periodOnlyCfg.periodMovementTotals = {
    ...(periodOnlyCfg.periodMovementTotals || {}),
    '2026': {
      year: '2026',
      arrivals: 60000,
      departures: 60000,
      totalMovements: 120000,
      source: DEFAULT_MOVEMENT_SOURCE,
      label: PERIOD_NO_MONTHLY_BREAKDOWN_LABEL
    }
  };
  assert.equal(hasMonthlyMovementsBreakdown(periodOnlyCfg, '2026'), false);
  const fallback = resolvePeriodMovementFallback(periodOnlyCfg, '2026');
  assert.ok(fallback);
  assert.equal(fallback.totalMovements, 120000);
  assert.equal(fallback.label, 'tanpa rincian bulan');

  const manualEntries: Record<number, ManualMonthlyWSREntry> = {
    0: {
      monthIndex: 0,
      monthName: 'Januari',
      year: 2026,
      totalStrike: 3,
      strikeWithDamage: 0,
      strikeNoDamage: 3, // legacy manual field without confirmedNoDamage
      totalOccurrence: 4,
      totalPatroli: 60,
      totalSatwa: 200,
      notes: ''
    }
  };
  const ds = buildExecutiveReportDataset({
    yearNum: 2026,
    asOfDate: new Date('2026-06-15T10:00:00+07:00'),
    manualEntries,
    config: periodOnlyCfg
  });
  assert.equal(ds.withoutMonthlyBreakdown, true);
  assert.equal(ds.totalYtd.movements, 120000);
  assert.equal(ds.summaryCards.strikeConfirmedNoDamage, 0, 'Unverified legacy manual NoDamage must NOT count as confirmed No Damage');
  assert.equal(ds.summaryCards.strikeDamageUnknown, 3);
  assert.equal(ds.summaryCards.strikeRateDisplay, '0,25');
  assert.equal(ds.summaryCards.strikeDamageRateDisplay, 'Belum dapat dihitung');

  // Verify shared engine parity with multi-year analytics calculator (Dashboard & Excel source)
  const multi = compileMultiYearWildlifeMetrics([], [], [], [], {
    yearNum: 2026,
    asOfDate: new Date('2026-06-15T10:00:00+07:00'),
    manualEntries,
    config: periodOnlyCfg
  });
  assert.equal(multi.executiveDataset.totalYtd.movements, ds.totalYtd.movements);
  assert.equal(multi.executiveDataset.summaryCards.strikeRateDisplay, ds.summaryCards.strikeRateDisplay);
  assert.equal(multi.executiveDataset.withoutMonthlyBreakdown, true);
}

// 6. Reconciliation & Final WSR filtering
{
  const finalReport = {
    id: 'f1',
    createdAt: '2026-01-10T10:00:00Z',
    hariTanggal: 'Sabtu, 10 Januari 2026',
    statusLaporan: 'Final Report',
    isDraft: false,
    isTestData: false
  } as WildlifeStrikeReport;
  const draftReport = {
    ...finalReport,
    id: 'd1',
    isDraft: true
  } as WildlifeStrikeReport;
  const preliminaryReport = {
    ...finalReport,
    id: 'p1',
    statusLaporan: 'Preliminary Report'
  } as WildlifeStrikeReport;

  const filtered = filterFinalStrikeReportsForPeriod([finalReport, draftReport, preliminaryReport], {
    yearNum: 2026
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'f1');

  const rec = reconcileActiveSourceWithFinalReports({
    activeSourceCount: 5,
    activeSourceType: 'manual',
    finalWsrCount: 1,
    periodLabel: '2026 YTD',
    lang: 'id'
  });
  assert.equal(rec.matches, false);
  assert.equal(rec.difference, 4);
  assert.equal(rec.absDifference, 4);
  assert.ok(rec.warningMessage?.includes('selisih 4 kejadian'));
}

// 7. Admin-configurable damaging categories
{
  assert.equal(isCategoryConsideredDamaging('Minor Damage', DEFAULT_DAMAGING_CATEGORIES), true);
  assert.equal(
    isCategoryConsideredDamaging('Minor Damage', ['Substantial Damage', 'Severe Damage']),
    false
  );
  assert.equal(isCategoryConsideredDamaging('Damage Unknown', DEFAULT_DAMAGING_CATEGORIES), false);
}

// 8. Benchmark disclaimers, Tahap 2 default thresholds (2.60 / 3.00 / Usulan), hidden internal target, and explicit unconfigured fallback
{
  const def = createDefaultStrikeRateSettings();
  assert.equal(def.showInternalTarget, false, 'Internal target must default to hidden (false)');
  assert.equal(def.proposedInternalTargetRatified, false);
  assert.equal(def.proposedInternalTargetStatus, 'Usulan, belum disahkan manajemen');
  assert.equal(def.evaluationCategories.terkendaliMax, 2.6);
  assert.equal(def.evaluationCategories.warningMax, 3.0);
  assert.equal(def.evaluationCategories.criticalReviewMin, 3.0);
  assert.equal(def.evaluationCategories.status, 'Usulan');

  const evalRes = evaluateStrikeRateCategory(1.09, def, 'id');
  assert.equal(evalRes.isConfigured, true);
  assert.equal(evalRes.tone, 'terkendali');
  assert.equal(evalRes.label, 'Dalam ambang (status: Usulan)');

  const explicitUnconfigured = evaluateStrikeRateCategory(
    1.09,
    {
      ...def,
      evaluationCategories: {
        terkendaliMax: null,
        warningMax: null,
        criticalReviewMin: null,
        status: 'Usulan',
        statusLabel: 'Ambang belum dikonfigurasi'
      }
    },
    'id'
  );
  assert.equal(explicitUnconfigured.isConfigured, false);
  assert.equal(explicitUnconfigured.tone, 'neutral');
  assert.equal(explicitUnconfigured.label, 'Ambang belum dikonfigurasi');

  assert.ok(CANADA_BENCHMARK_DISCLAIMER_ID.includes('Benchmark kontekstual (Kanada), bukan batas ICAO'));
  assert.equal(
    STRIKE_RATE_CAVEAT_ID,
    'Strike Rate adalah rasio agregat periode, bukan probabilitas bahwa penerbangan tertentu mengalami strike.'
  );
}

console.log('✅ All Strike Rate & Strike Damage Rate Engine tests PASSED!');
