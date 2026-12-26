import * as XLSX from 'xlsx';
import {
  ExecutiveReportConfig,
  ManualMonthlyWSREntry,
  MonthlyReportDocument,
  OccurrenceReport,
  PatrolReport,
  WildlifeStrikeReport
} from '../types';
import {
  BirdSpeciesStats,
  MONTH_NAMES_INFO,
  MonthlyWildlifeMetric
} from '../data/wildlifePopulationAnalyticsData';
import {
  buildExecutiveReportDataset,
  ExecutiveReportDataset
} from './executiveReportEngine';

import { fmtDec, fmtInt } from './numberFormat';
import {
  CANADA_BENCHMARK_DISCLAIMER_ID,
  PROPOSED_TARGET_STATUS_DEFAULT,
  STRIKE_RATE_CAVEAT_ID
} from './strikeRateEngine';

export interface MultiYearAnalyticsResult {
  timelineData: MonthlyWildlifeMetric[]; // All months in chronological order (2025 - 2026 dst)
  data2025: MonthlyWildlifeMetric[]; // 12 months of 2025
  data2026: MonthlyWildlifeMetric[]; // 12 months of 2026
  data2027: MonthlyWildlifeMetric[]; // 12 months of 2027 (Admin SPI Target allocation)
  comparisonByMonth: Array<{
    monthIndex: number;
    monthName: string;
    monthShort: string;
    strikes2025: number;
    strikes2026: number;
    strikes2027: number;
    occurrences2025: number;
    occurrences2026: number;
    occurrences2027: number;
    birds2025: number;
    birds2026: number;
    birds2027: number;
    damage2025: number;
    damage2026: number;
    damage2027: number;
    deltaStrikes26vs25: number;
    pctStrikes26vs25: number;
    deltaBirds26vs25: number;
    pctBirds26vs25: number;
    season: 'migrasi' | 'pancaroba' | 'kemarau';
    seasonLabel: string;
  }>;
  yearlyTotals: {
    year2025: {
      strikes: number;
      occurrences: number;
      birds: number;
      damage: number;
      confirmedNoDamage: number;
      damageUnknown: number;
      movements: number;
      strikeRate: number;
      strikeRateDisplay: string;
      strikeDamageRateDisplay: string;
      damagePercentageDisplay: string;
      confirmationCoverageText: string;
    };
    year2026: {
      strikes: number;
      occurrences: number;
      birds: number;
      damage: number;
      confirmedNoDamage: number;
      damageUnknown: number;
      movements: number;
      strikeRate: number;
      strikeRateDisplay: string;
      strikeDamageRateDisplay: string;
      damagePercentageDisplay: string;
      confirmationCoverageText: string;
    };
    year2027: { strikes: number; occurrences: number; birds: number; damage: number; movements: number; strikeRate: number };
  };
  speciesStats: BirdSpeciesStats[];
  dominantSpeciesName: string;
  peakMonthRisk: { monthName: string; year: number; strikes: number; birds: number };
  executiveDataset: ExecutiveReportDataset;
}

export interface CompileMultiYearOptions {
  yearNum?: number;
  asOfDate?: Date;
  manualEntries?: Record<number, ManualMonthlyWSREntry>;
  manualEntries2025?: Record<number, ManualMonthlyWSREntry>;
  config?: Partial<ExecutiveReportConfig> | null;
}

function distributeTargetInteger(total: number, index: number): number {
  const safeTotal = Math.max(0, Math.round(total));
  const base = Math.floor(safeTotal / 12);
  const rem = safeTotal % 12;
  return index < rem ? base + 1 : base;
}

export function compileMultiYearWildlifeMetrics(
  strikes: WildlifeStrikeReport[] = [],
  occurrences: OccurrenceReport[] = [],
  patrols: PatrolReport[] = [],
  monthlyDocuments: MonthlyReportDocument[] = [],
  options: CompileMultiYearOptions = {}
): MultiYearAnalyticsResult {
  const exec = buildExecutiveReportDataset({
    yearNum: options.yearNum || 2026,
    asOfDate: options.asOfDate,
    strikes,
    occurrences,
    patrols,
    monthlyDocuments,
    manualEntries: options.manualEntries,
    manualEntries2025: options.manualEntries2025,
    config: options.config
  });

  const toMonthlyMetric = (
    r: typeof exec.monthlyRows[number],
    dominantOverride?: string
  ): MonthlyWildlifeMetric => ({
    year: r.year,
    monthIndex: r.monthIndex,
    monthName: r.monthName,
    monthShort: r.monthShort,
    periodKey: r.periodKey,
    label: `${r.monthShort} ${r.year}`,
    strikes: r.totalStrike,
    strikesWithDamage: r.strikeWithDamage,
    strikesNoDamage: r.strikeConfirmedNoDamage,
    occurrences: r.totalOccurrence,
    totalBirdPopulation: r.totalSatwa,
    patrolCount: r.totalPatroli,
    aircraftMovements: r.aircraftMovements,
    strikeRatePer10kMovements: r.strikeRatePer10kMovements ?? 0,
    dominantSpecies: dominantOverride || '-',
    season: r.season,
    seasonLabel: r.seasonLabel,
    weatherRisk: MONTH_NAMES_INFO[r.monthIndex]?.weather || '-',
    recommendedMitigation: r.recommendedMitigation,
    isRealData: r.hasOperationalData
  });

  const topSpecies2026 =
    exec.speciesRows.find((sp) => !sp.isUnidentifiedBucket && sp.populasi2026 > 0)?.namaIndonesia || '-';

  const data2025: MonthlyWildlifeMetric[] = exec.rows2025.map((r) =>
    toMonthlyMetric(r, r.hasOperationalData ? 'Sesuai Baseline 2025' : '-')
  );
  const data2026: MonthlyWildlifeMetric[] = exec.monthlyRows.map((r) =>
    toMonthlyMetric(r, r.hasOperationalData ? topSpecies2026 : '-')
  );

  // 2027 derived strictly from Admin-editable targets2027 config
  const t27 = exec.sec4Subtotals.targets2027;
  const data2027: MonthlyWildlifeMetric[] = MONTH_NAMES_INFO.map((mInfo, idx) => {
    const strikes27 = distributeTargetInteger(t27.strikesTarget, idx);
    const dmg27 = distributeTargetInteger(t27.damageTarget, idx);
    const occ27 = distributeTargetInteger(t27.occurrencesTarget, idx);
    const birds27 = distributeTargetInteger(t27.populationTarget, idx);
    const mov27 = distributeTargetInteger(t27.movementsTarget, idx);
    return {
      year: 2027,
      monthIndex: idx,
      monthName: mInfo.full,
      monthShort: mInfo.short,
      periodKey: `2027-${String(idx + 1).padStart(2, '0')}`,
      label: `${mInfo.short} 2027`,
      strikes: strikes27,
      strikesWithDamage: dmg27,
      strikesNoDamage: Math.max(0, strikes27 - dmg27),
      occurrences: occ27,
      totalBirdPopulation: birds27,
      patrolCount: 0,
      aircraftMovements: mov27,
      strikeRatePer10kMovements:
        mov27 > 0 ? Number(((strikes27 / mov27) * 10000).toFixed(2)) : t27.strikeRateTarget,
      dominantSpecies: '-',
      season: mInfo.season,
      seasonLabel: mInfo.seasonLabel,
      weatherRisk: mInfo.weather,
      recommendedMitigation: 'Target SPI 2027 (dapat dikonfigurasi Admin WHU).',
      isRealData: false
    };
  });

  const timelineData: MonthlyWildlifeMetric[] = [...data2025, ...data2026, ...data2027];

  const comparisonByMonth = MONTH_NAMES_INFO.map((mInfo, idx) => {
    const s25 = data2025[idx];
    const s26 = data2026[idx];
    const s27 = data2027[idx];

    const deltaStrikes = s26.strikes - s25.strikes;
    const pctStrikes = s25.strikes > 0 ? Math.round((deltaStrikes / s25.strikes) * 100) : 0;

    const deltaBirds = s26.totalBirdPopulation - s25.totalBirdPopulation;
    const pctBirds = s25.totalBirdPopulation > 0 ? Math.round((deltaBirds / s25.totalBirdPopulation) * 100) : 0;

    return {
      monthIndex: idx,
      monthName: mInfo.full,
      monthShort: mInfo.short,
      strikes2025: s25.strikes,
      strikes2026: s26.strikes,
      strikes2027: s27.strikes,
      occurrences2025: s25.occurrences,
      occurrences2026: s26.occurrences,
      occurrences2027: s27.occurrences,
      birds2025: s25.totalBirdPopulation,
      birds2026: s26.totalBirdPopulation,
      birds2027: s27.totalBirdPopulation,
      damage2025: s25.strikesWithDamage,
      damage2026: s26.strikesWithDamage,
      damage2027: s27.strikesWithDamage,
      deltaStrikes26vs25: deltaStrikes,
      pctStrikes26vs25: pctStrikes,
      deltaBirds26vs25: deltaBirds,
      pctBirds26vs25: pctBirds,
      season: mInfo.season,
      seasonLabel: mInfo.seasonLabel
    };
  });

  const yearlyTotals = {
    year2025: {
      strikes: exec.sec4Subtotals.total2025JulDec.strikes,
      occurrences: exec.sec4Subtotals.total2025JulDec.occurrences,
      birds: exec.sec4Subtotals.total2025JulDec.birds,
      damage: exec.sec4Subtotals.total2025JulDec.damage,
      confirmedNoDamage: exec.sec4Subtotals.total2025JulDec.confirmedNoDamage,
      damageUnknown: exec.sec4Subtotals.total2025JulDec.damageUnknown,
      movements: exec.sec4Subtotals.total2025JulDec.movements,
      strikeRate: exec.sec4Subtotals.total2025JulDec.strikeRatePer10kMovements ?? 0,
      strikeRateDisplay: exec.sec4Subtotals.total2025JulDec.strikeRateDisplay,
      strikeDamageRateDisplay: exec.sec4Subtotals.total2025JulDec.strikeDamageRateDisplay,
      damagePercentageDisplay: exec.sec4Subtotals.total2025JulDec.damagePercentageDisplay,
      confirmationCoverageText: exec.sec4Subtotals.total2025JulDec.confirmationCoverageText
    },
    year2026: {
      strikes: exec.totalYtd.strikes,
      occurrences: exec.totalYtd.occurrences,
      birds: exec.totalYtd.birds,
      damage: exec.totalYtd.damage,
      confirmedNoDamage: exec.totalYtd.confirmedNoDamage,
      damageUnknown: exec.totalYtd.damageUnknown,
      movements: exec.totalYtd.movements,
      strikeRate: exec.totalYtd.strikeRatePer10kMovements ?? 0,
      strikeRateDisplay: exec.totalYtd.strikeRateDisplay,
      strikeDamageRateDisplay: exec.totalYtd.strikeDamageRateDisplay,
      damagePercentageDisplay: exec.totalYtd.damagePercentageDisplay,
      confirmationCoverageText: exec.totalYtd.confirmationCoverageText
    },
    year2027: {
      strikes: t27.strikesTarget,
      occurrences: t27.occurrencesTarget,
      birds: t27.populationTarget,
      damage: t27.damageTarget,
      movements: t27.movementsTarget,
      strikeRate: t27.strikeRateTarget
    }
  };

  const speciesStats: BirdSpeciesStats[] = exec.speciesRows.map((sp) => ({
    id: sp.id,
    namaIndonesia: sp.namaIndonesia,
    namaLatin: sp.namaLatin,
    kategoriRisiko: sp.kategoriRisiko,
    bobotRataRataGram: sp.bobotRataRataGram,
    perilakuFlocking: (sp.perilakuFlocking as BirdSpeciesStats['perilakuFlocking']) || 'Soliter',
    habitatUtama: sp.habitatUtama,
    populasi2025: sp.populasi2025,
    populasi2026: sp.populasi2026,
    populasi2027: distributeTargetInteger(t27.populationTarget, 0),
    strikes2025: sp.strikes2025,
    strikes2026: sp.strikes2026,
    deskripsiMitigasi: sp.deskripsiMitigasi
  }));

  const dominantRow = exec.speciesRows.find((s) => !s.isUnidentifiedBucket) || exec.speciesRows[0];
  const dominantSpeciesName = dominantRow
    ? dominantRow.namaLatin && dominantRow.namaLatin !== '-'
      ? `${dominantRow.namaIndonesia} (${dominantRow.namaLatin})`
      : dominantRow.namaIndonesia
    : '-';

  let maxStrikes = -1;
  let peak = { monthName: '-', year: 2026, strikes: 0, birds: 0 };
  [...data2025, ...data2026].forEach((item) => {
    if (item.strikes > maxStrikes) {
      maxStrikes = item.strikes;
      peak = {
        monthName: item.monthName,
        year: item.year,
        strikes: item.strikes,
        birds: item.totalBirdPopulation
      };
    }
  });

  return {
    timelineData,
    data2025,
    data2026,
    data2027,
    comparisonByMonth,
    yearlyTotals,
    speciesStats,
    dominantSpeciesName,
    peakMonthRisk: peak,
    executiveDataset: exec
  };
}

export function exportWildlifeAnalyticsToExcel(analytics: MultiYearAnalyticsResult) {
  const wb = XLSX.utils.book_new();
  const exec = analytics.executiveDataset;
  const targetSettings = exec.config.strikeRateSettings;

  // Sheet 1: Linimasa Operasional 2025 & Tahun Aktif (Tanpa 0 kerusakan palsu)
  const timelineRows = [...exec.rows2025, ...exec.monthlyRows];
  const timelineSheetData = timelineRows.map((d, idx) => ({
    No: idx + 1,
    Tahun: d.year,
    Bulan: d.monthName,
    'Status Periode': d.isCurrentPartial ? 'bulan berjalan' : d.status,
    'Kode Periode': d.periodKey,
    'Total Wildlife Strike': d.totalStrike,
    'Strike Ada Kerusakan (Terkonfirmasi)': d.strikeWithDamage,
    'Strike No Damage (Terkonfirmasi)': d.strikeConfirmedNoDamage,
    'Strike Damage Unknown (Belum Terverifikasi)': d.strikeDamageUnknown,
    'Cakupan Konfirmasi Kerusakan': d.confirmationCoverageText,
    'Total Occurrence (WHR)': d.totalOccurrence,
    'Populasi Burung Teramati (Ekor)': d.totalSatwa,
    'Jumlah Inspeksi / Patroli (WOR)': d.totalPatroli,
    'Kedatangan Pesawat': d.aircraftArrivals > 0 ? d.aircraftArrivals : '-',
    'Keberangkatan Pesawat': d.aircraftDepartures > 0 ? d.aircraftDepartures : '-',
    'Total Pergerakan Pesawat': d.aircraftMovements > 0 ? d.aircraftMovements : '—',
    'Sumber Data Pergerakan': d.aircraftMovements > 0 ? d.aircraftMovementsSource : '-',
    'Strike Rate (per 10.000 Pergerakan)': d.strikeRateDisplay,
    'Strike Damage Rate (per 10.000 Pergerakan)': d.strikeDamageRateDisplay,
    'Persentase Kerusakan (%)': d.damagePercentageDisplay,
    Musim: d.seasonLabel,
    'Rekomendasi Mitigasi': d.recommendedMitigation
  }));
  const wsTimeline = XLSX.utils.json_to_sheet(timelineSheetData);
  XLSX.utils.book_append_sheet(wb, wsTimeline, 'Linimasa Operasional');

  // Sheet 2: Perbandingan Bulanan 2025 vs Tahun Aktif vs 2027
  const comparisonSheetData = exec.comparisonRows.map((c, idx) => ({
    No: idx + 1,
    Bulan: c.monthName,
    [`Status ${exec.yearStr}`]: c.isDec2026Partial ? 'bulan berjalan' : c.status2026,
    'Strike 2025': c.strikes2025 ?? '-',
    [`Strike ${exec.yearStr}`]: c.strikes2026,
    'Delta Strike': c.deltaStrikes26vs25 ?? '-',
    '% Perubahan Strike': c.pctStrikes26vs25 !== null ? `${fmtDec(c.pctStrikes26vs25, 1, 'id')}%` : '-',
    'Strike 2027 (Target SPI)': c.strikes2027Target,
    'Occurrence 2025': c.occurrences2025 ?? '-',
    [`Occurrence ${exec.yearStr}`]: c.occurrences2026,
    'Populasi Burung 2025': c.birds2025 ?? '-',
    [`Populasi Burung ${exec.yearStr}`]: c.birds2026,
    'Delta Burung': c.deltaBirds26vs25 ?? '-',
    '% Perubahan Populasi': c.pctBirds26vs25 !== null ? `${fmtDec(c.pctBirds26vs25, 1, 'id')}%` : '-',
    'Kerusakan Pesawat 2025': c.damage2025 ?? '-',
    [`Kerusakan Pesawat ${exec.yearStr}`]: c.damage2026,
    Musim: c.seasonLabel
  }));
  const wsComp = XLSX.utils.json_to_sheet(comparisonSheetData);
  XLSX.utils.book_append_sheet(wb, wsComp, `Komparasi 2025 vs ${exec.yearStr}`);

  // Sheet 3: Rekapitulasi Tahunan & Strike Rate (Konsisten 100% dengan Dashboard & PDF)
  const movLabel26 = exec.withoutMonthlyBreakdown
    ? `${fmtInt(exec.totalYtd.movements, 'id')} (tanpa rincian bulan)`
    : exec.totalYtd.movements > 0
    ? fmtInt(exec.totalYtd.movements, 'id')
    : '—';
  const summarySheetData = [
    {
      Parameter: 'Total Wildlife Strike',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.strikes,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.strikes,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.strikes,
      [exec.periodBadgeText]: exec.totalYtd.strikes,
      'Tahun 2027 (Target SPI)': exec.sec4Subtotals.targets2027.strikesTarget,
      Keterangan: exec.reconciliation.matches
        ? 'Sinkron dengan jumlah WSR berstatus Final'
        : exec.reconciliation.warningMessage || ''
    },
    {
      Parameter: 'Strike Ada Kerusakan (Terkonfirmasi)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.damage,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.damage,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.damage,
      [exec.periodBadgeText]: exec.totalYtd.damage,
      'Tahun 2027 (Target SPI)': exec.sec4Subtotals.targets2027.damageTarget,
      Keterangan: `Kategori damaging: ${(targetSettings?.damagingCategories || []).join(', ')}`
    },
    {
      Parameter: 'Strike No Damage (Terkonfirmasi)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.confirmedNoDamage,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.confirmedNoDamage,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.confirmedNoDamage,
      [exec.periodBadgeText]: exec.totalYtd.confirmedNoDamage,
      'Tahun 2027 (Target SPI)': '-',
      Keterangan: 'Hanya kasus dengan bukti/konfirmasi tertulis operator atau organisasi perawatan'
    },
    {
      Parameter: 'Strike Damage Unknown (Belum Terverifikasi)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.damageUnknown,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.damageUnknown,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.damageUnknown,
      [exec.periodBadgeText]: exec.totalYtd.damageUnknown,
      'Tahun 2027 (Target SPI)': '-',
      Keterangan: exec.totalYtd.confirmationCoverageText
    },
    {
      Parameter: 'Total Pergerakan Pesawat (Aircraft Movements)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.movements,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.movements,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.movements,
      [exec.periodBadgeText]: movLabel26,
      'Tahun 2027 (Target SPI)': exec.sec4Subtotals.targets2027.movementsTarget,
      Keterangan: `Sumber: ${exec.totalYtd.movementSource}`
    },
    {
      Parameter: 'Strike Rate (per 10.000 Pergerakan)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.strikeRateDisplay,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.strikeRateDisplay,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.strikeRateDisplay,
      [exec.periodBadgeText]: exec.totalYtd.strikeRateDisplay,
      'Tahun 2027 (Target SPI)': fmtDec(exec.sec4Subtotals.targets2027.strikeRateTarget, 2, 'id'),
      Keterangan: targetSettings?.showInternalTarget
        ? `Target internal <= ${fmtDec(targetSettings?.proposedInternalTarget ?? 1, 2, 'id')} (${targetSettings?.proposedInternalTargetStatus || PROPOSED_TARGET_STATUS_DEFAULT}). ${STRIKE_RATE_CAVEAT_ID}`
        : `Ambang evaluasi: Dalam ambang <= ${fmtDec(targetSettings?.evaluationCategories?.terkendaliMax ?? 2.6, 2, 'id')} | Waspada s.d. ${fmtDec(targetSettings?.evaluationCategories?.warningMax ?? 3.0, 2, 'id')} (status: ${targetSettings?.evaluationCategories?.status || 'Usulan'}). ${STRIKE_RATE_CAVEAT_ID}`
    },
    {
      Parameter: 'Strike Damage Rate (per 10.000 Pergerakan)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.strikeDamageRateDisplay,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.strikeDamageRateDisplay,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.strikeDamageRateDisplay,
      [exec.periodBadgeText]: exec.totalYtd.strikeDamageRateDisplay,
      'Tahun 2027 (Target SPI)': '-',
      Keterangan: exec.totalYtd.confirmationCoverageText
    },
    {
      Parameter: 'Damage Percentage (%)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.damagePercentageDisplay,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.damagePercentageDisplay,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.damagePercentageDisplay,
      [exec.periodBadgeText]: exec.totalYtd.damagePercentageDisplay,
      'Tahun 2027 (Target SPI)': '-',
      Keterangan: `${exec.totalYtd.confirmationCoverageText} | ${CANADA_BENCHMARK_DISCLAIMER_ID}: ${fmtDec(targetSettings?.canadaBenchmarkAvg2010_2014 ?? 2.6, 1, 'id')} & ${fmtDec(targetSettings?.canadaBenchmarkRef ?? 3, 0, 'id')} / 10.000`
    },
    {
      Parameter: 'Total Occurrence Satwa (WHR)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.occurrences,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.occurrences,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.occurrences,
      [exec.periodBadgeText]: exec.totalYtd.occurrences,
      'Tahun 2027 (Target SPI)': exec.sec4Subtotals.targets2027.occurrencesTarget,
      Keterangan: exec.sec4Subtotals.targets2027.documentSource
    },
    {
      Parameter: 'Populasi Teramati (Ekor)',
      'Tahun 2025 (Jul-Des)': exec.sec4Subtotals.total2025JulDec.birds,
      'Jul-Nov 2025 (Setara)': exec.sec4Subtotals.julNov2025.birds,
      [`Jul-Nov ${exec.yearStr} (Setara)`]: exec.sec4Subtotals.julNov2026.birds,
      [exec.periodBadgeText]: exec.totalYtd.birds,
      'Tahun 2027 (Target SPI)': exec.sec4Subtotals.targets2027.populationTarget,
      Keterangan: exec.populationFootnote
    }
  ];
  const wsSummary = XLSX.utils.json_to_sheet(summarySheetData);
  XLSX.utils.book_append_sheet(wb, wsSummary, 'Ringkasan Tahunan');

  // Sheet 4: Populasi per Spesies Burung
  const speciesSheetData = exec.speciesRows.map((sp, idx) => ({
    No: idx + 1,
    'Nama Spesies Burung': sp.namaIndonesia,
    'Nama Ilmiah / Latin': sp.namaLatin,
    'Tingkat Risiko': sp.kategoriRisiko,
    'Populasi 2025 (Jul-Des)': sp.populasi2025,
    [`Populasi ${exec.yearStr} (${exec.periodBadgeText})`]: sp.populasi2026,
    'Insiden Strike 2025': sp.strikes2025,
    [`Insiden Strike ${exec.yearStr}`]: sp.strikes2026,
    'Tindakan Mitigasi Rekomendasi': sp.deskripsiMitigasi
  }));
  const wsSpecies = XLSX.utils.json_to_sheet(speciesSheetData);
  XLSX.utils.book_append_sheet(wb, wsSpecies, 'Populasi per Spesies');

  XLSX.writeFile(
    wb,
    `Dashboard_Wildlife_Strike_Occurrence_Populasi_Burung_${exec.yearStr}_${exec.asOfIsoDate}.xlsx`
  );
}
