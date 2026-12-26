import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PrintStaticBarChart, StaticMonthlyBarRow } from '../src/components/PrintStaticBarChart';
import { classifyMonthRowData, formatMonthlyCellForReport } from '../src/utils/monthlyReportStatus';
import { MONTH_NAMES_INFO } from '../src/data/wildlifePopulationAnalyticsData';

console.log('Running Static Print SVG Chart & Empty/Partial/Full Data tests...');

const refDec2026 = new Date(2026, 11, 4); // 4 Desember 2026 (Desember = bulan berjalan)

const SAMPLE_2026_CHART_FIXTURE = [
  { strikes: 2, damage: 1, occurrences: 12, birds: 1850 },
  { strikes: 3, damage: 0, occurrences: 8, birds: 1420 },
  { strikes: 2, damage: 0, occurrences: 10, birds: 1510 },
  { strikes: 1, damage: 0, occurrences: 7, birds: 1290 },
  { strikes: 2, damage: 1, occurrences: 9, birds: 1380 },
  { strikes: 1, damage: 0, occurrences: 6, birds: 1120 },
  { strikes: 2, damage: 0, occurrences: 8, birds: 1340 },
  { strikes: 3, damage: 1, occurrences: 11, birds: 1610 },
  { strikes: 2, damage: 0, occurrences: 9, birds: 1490 },
  { strikes: 2, damage: 0, occurrences: 10, birds: 1560 },
  { strikes: 3, damage: 1, occurrences: 12, birds: 1720 },
  { strikes: 1, damage: 0, occurrences: 5, birds: 940 }
];

// Case 1: Laporan dengan DATA PENUH (12 bulan terisi)
const fullRows: StaticMonthlyBarRow[] = SAMPLE_2026_CHART_FIXTURE.map((d, idx) => ({
  monthIndex: idx,
  shortMonth: MONTH_NAMES_INFO[idx].short,
  monthName: MONTH_NAMES_INFO[idx].full,
  totalStrike: d.strikes,
  strikeWithDamage: d.damage,
  strikeNoDamage: Math.max(0, d.strikes - d.damage),
  confirmedNoDamage: idx % 2 === 0 ? Math.max(0, d.strikes - d.damage) : 0,
  damageUnknown: idx % 2 === 1 ? Math.max(0, d.strikes - d.damage) : 0,
  totalOccurrence: d.occurrences,
  totalPatroli: 90,
  totalSatwa: d.birds,
  notes: 'Terverifikasi'
}));

const fullSvgHtml = renderToStaticMarkup(
  React.createElement(PrintStaticBarChart, {
    title: 'Grafik Batang Input Manual Tahun 2026 - Wildlife Strike (WSR)',
    yearLabel: '2026',
    metric: 'strikes',
    rows: fullRows,
    referenceDate: refDec2026
  })
);

assert.ok(fullSvgHtml.includes('<svg'), 'Static print SVG must render cleanly');
assert.ok(fullSvgHtml.includes('whu-pat-damage'), 'Must define B&W diagonal hatch pattern for Ada Kerusakan');
assert.ok(fullSvgHtml.includes('whu-pat-nodamage'), 'Must define B&W dot pattern for No Damage (Terkonfirmasi)');
assert.ok(fullSvgHtml.includes('whu-pat-unknown'), 'Must define B&W cross pattern for Damage Unknown (Belum Terverifikasi)');
assert.ok(fullSvgHtml.includes('No Damage (Terkonfirmasi)'), 'Legend must show confirmed No Damage separately');
assert.ok(fullSvgHtml.includes('Damage Unknown (Belum Terverifikasi)'), 'Legend must show Damage Unknown separately');
assert.ok(fullSvgHtml.includes('translate(20, 263)'), '4-item legend grid must stay within 980x314 viewBox');
assert.ok(fullSvgHtml.includes('translate(370, 18)'), '2x2 legend grid column 2 row 2 must stay inside 980x314 viewBox');
assert.ok(fullSvgHtml.includes('Satuan: Kejadian Strike (WSR)'), 'Must render unit label');
assert.ok(!fullSvgHtml.includes('Belum ada data tercatat'), 'Full data must not show empty-year notice');
MONTH_NAMES_INFO.forEach((m) => {
  assert.ok(fullSvgHtml.includes(`>${m.short}<`), `Full SVG must render X-axis label ${m.short}`);
});
// Verify table-chart value parity for full rows
fullRows.forEach((r) => {
  const meta = classifyMonthRowData(r, 2026, refDec2026);
  assert.equal(meta.hasData, true);
  assert.equal(formatMonthlyCellForReport(r.totalStrike, meta), String(r.totalStrike));
});

// Case 2: Laporan dengan DATA SEBAGIAN (Jan-Ags terisi, Sep-Nov kosong, Des = bulan berjalan)
const partialRows: StaticMonthlyBarRow[] = SAMPLE_2026_CHART_FIXTURE.map((d, idx) => {
  const populated = idx <= 7;
  return {
    monthIndex: idx,
    shortMonth: MONTH_NAMES_INFO[idx].short,
    monthName: MONTH_NAMES_INFO[idx].full,
    totalStrike: populated ? d.strikes : 0,
    strikeWithDamage: populated ? d.damage : 0,
    strikeNoDamage: populated ? Math.max(0, d.strikes - d.damage) : 0,
    totalOccurrence: populated ? d.occurrences : 0,
    totalPatroli: populated ? 88 : 0,
    totalSatwa: populated ? d.birds : 0,
    notes: ''
  };
});

const partialSvgHtml = renderToStaticMarkup(
  React.createElement(PrintStaticBarChart, {
    title: 'Grafik Batang Partial 2026',
    yearLabel: '2026',
    metric: 'strikes',
    rows: partialRows,
    referenceDate: refDec2026
  })
);

assert.ok(partialSvgHtml.includes('Belum ada'), 'Empty non-current months must be tagged');
assert.ok(partialSvgHtml.includes('Berjalan'), 'Empty current month (Des) must be tagged Berjalan');

// Sep (idx 8) has no data -> "Belum ada data", NOT "0"
const sepMeta = classifyMonthRowData(partialRows[8], 2026, refDec2026);
assert.equal(sepMeta.state, 'no_data');
assert.equal(formatMonthlyCellForReport(0, sepMeta), 'Belum ada data');

// Des (idx 11) is current month with no data -> "Bulan berjalan", NOT "0"
const decMeta = classifyMonthRowData(partialRows[11], 2026, refDec2026);
assert.equal(decMeta.state, 'current_month');
assert.equal(formatMonthlyCellForReport(0, decMeta), 'Bulan berjalan');

// Case 3: Laporan TANPA DATA (all 12 months 0)
const emptyRows: StaticMonthlyBarRow[] = MONTH_NAMES_INFO.map((m, idx) => ({
  monthIndex: idx,
  shortMonth: m.short,
  monthName: m.full,
  totalStrike: 0,
  strikeWithDamage: 0,
  strikeNoDamage: 0,
  totalOccurrence: 0,
  totalPatroli: 0,
  totalSatwa: 0,
  notes: ''
}));

const emptySvgHtml = renderToStaticMarkup(
  React.createElement(PrintStaticBarChart, {
    title: 'Grafik Batang Kosong 2026',
    yearLabel: '2026',
    metric: 'strikes',
    rows: emptyRows,
    referenceDate: refDec2026
  })
);

assert.ok(emptySvgHtml.includes('Belum ada data tercatat untuk tahun 2026'), 'No-data chart must display empty notice');
assert.ok(emptySvgHtml.includes('Berjalan'), 'No-data chart for current year must still mark current month');
MONTH_NAMES_INFO.forEach((m, idx) => {
  assert.ok(emptySvgHtml.includes(`>${m.short}<`), `Empty SVG must still render month axis ${m.short}`);
  const meta = classifyMonthRowData(emptyRows[idx], 2026, refDec2026);
  assert.notEqual(formatMonthlyCellForReport(0, meta), '0', 'Empty month table cell must not print raw 0');
});

console.log('All Static Print SVG Chart & Empty/Partial/Full Data tests passed!');
