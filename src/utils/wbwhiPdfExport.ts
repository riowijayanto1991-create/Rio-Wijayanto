/**
 * WBWHI Phase 7 — Executive PDF & CSV Analytical Reporting Exporter (CGK / WIII)
 *
 * Uses jsPDF + jspdf-autotable + official Soekarno-Hatta WHU assets.
 * Preserves full meteorological source transparency (METAR_WIII vs OPEN_METEO),
 * Asia/Jakarta timestamps, data-staleness disclosures, and non-causal correlation wording.
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { WbwhiAnalyticsSummaryResponse, WbwhiOperationalBriefingResponse } from '../types/wbwhi';
import { getAirsideSafetySealDataUrl, getSoekarnoHattaLogoDataUrl } from './airportAssets';
import { finalizeCorporatePages, toAsciiPdfSafe } from './corporatePdfReport';
import { getRuntimeKopNamaDivisi } from './corporateTextRules';
import { fmtDec, fmtInt } from './numberFormat';

const WBWHI_TABLE_MARGIN = { top: 21, right: 14, bottom: 19, left: 14 };

function ensureRoom(doc: jsPDF, y: number, needed: number): number {
  if (y + needed > 270) {
    doc.addPage();
    return 21;
  }
  return y;
}

function drawSectionHeading(doc: jsPDF, y: number, title: string): number {
  const safeY = ensureRoom(doc, y, 16);
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.25);
  doc.rect(14, safeY, pageWidth - 28, 6.2, 'FD');

  doc.setFillColor(2, 132, 199); // Sky 600
  doc.rect(14, safeY, 2.4, 6.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text(title, 18.5, safeY + 4.3);
  return safeY + 8.5;
}

function fmtNum(val: number | null | undefined, unit: string = '', decimals: number = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  const rounded = decimals === 0 ? fmtInt(Math.round(val), 'id') : fmtDec(val, decimals, 'id');
  return unit ? `${rounded} ${unit}` : rounded;
}

export function buildWbwhiAnalyticsPdfDocument(
  analytics: WbwhiAnalyticsSummaryResponse,
  options?: { periodLabel?: string; operatorName?: string }
): jsPDF {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Corporate Top Navy & Gold Strip
  doc.setFillColor(0, 43, 102);
  doc.rect(0, 0, pageWidth, 2.0, 'F');
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 2.0, pageWidth, 0.7, 'F');

  let y = 9.5;

  // Official Logos
  try {
    const logoUrl = getSoekarnoHattaLogoDataUrl();
    if (logoUrl) doc.addImage(logoUrl, 'PNG', 14, y - 0.5, 42, 12);
  } catch {
    // Ignore image errors cleanly in headless/print environments
  }

  try {
    const sealUrl = getAirsideSafetySealDataUrl();
    if (sealUrl) doc.addImage(sealUrl, 'PNG', pageWidth - 28, y - 1, 14, 14);
  } catch {
    // Ignore image errors cleanly
  }

  // Letterhead Text
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 43, 102);
  doc.text('PT ANGKASA PURA INDONESIA', pageWidth / 2, y + 2.5, { align: 'center' });

  y += 5.2;
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text(`${getRuntimeKopNamaDivisi().toUpperCase()} - CGK / WIII`, pageWidth / 2, y, { align: 'center' });

  y += 4.2;
  doc.setFontSize(7.6);
  doc.setTextColor(2, 132, 199);
  doc.text('WILDLIFE HAZARD MANAGEMENT UNIT (WHU) · WBWHI ANALYTICS', pageWidth / 2, y, { align: 'center' });

  y += 4.5;
  doc.setFillColor(240, 249, 255);
  doc.setDrawColor(186, 230, 253);
  doc.setLineWidth(0.35);
  doc.roundedRect(24, y, pageWidth - 48, 7.6, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.8);
  doc.setTextColor(3, 105, 161);
  doc.text('LAPORAN ANALITIK CUACA & BAHAYA SATWA (WBWHI WIII)', pageWidth / 2, y + 5.1, { align: 'center' });
  y += 10.5;

  // Metadata Strip
  const periodText = options?.periodLabel || (analytics.filtersApplied.days ? `${analytics.filtersApplied.days} Hari Terakhir` : 'Seluruh Periode');
  const filterSource = analytics.filtersApplied.sourceType === 'ALL' ? 'WOR + WHR + WSR' : analytics.filtersApplied.sourceType;
  const filterZone = analytics.filtersApplied.zoneId ? `Zona ${analytics.filtersApplied.zoneId}` : 'Semua Zona (1-6)';

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.2);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Periode: ${periodText}  |  Sumber Laporan: ${filterSource}  |  Cakupan: ${filterZone}  |  Waktu Cetak: ${analytics.generatedAtWib}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  if (options?.operatorName) {
    y += 3.6;
    doc.text(`Disusun / Diekspor oleh: ${options.operatorName}`, pageWidth / 2, y, { align: 'center' });
  }
  y += 3.5;

  doc.setDrawColor(2, 132, 199);
  doc.setLineWidth(0.75);
  doc.line(14, y, pageWidth - 14, y);
  y += 4.5;

  // Data Quality & Source Transparency Banner
  if (analytics.dataQuality.isStale) {
    doc.setFillColor(255, 251, 235);
    doc.setDrawColor(252, 211, 77);
    doc.rect(14, y, pageWidth - 28, 7.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(146, 64, 14);
    doc.text(
      `PERINGATAN DATA STALE: ${analytics.dataQuality.staleReason || 'Observasi terbaru melebihi ambang kesegaran data.'}`,
      17,
      y + 4.8
    );
    y += 10;
  }

  // Section 1: KPI Ringkas & Kualitas Data
  y = drawSectionHeading(doc, y, '1. RINGKASAN EKSEKUTIF & KUALITAS DATA METEOROLOGI WIII');

  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [['Indikator Operasional', 'Nilai Terukur', 'Indikator Meteorologi & GIS', 'Nilai Terukur']],
    body: [
      [
        'Total Observasi Cuaca',
        `${analytics.dataQuality.totalObservations} (${analytics.dataQuality.actualMetarCount} METAR / ${analytics.dataQuality.modelOpenMeteoCount} NWP)`,
        'Suhu & Kelembapan Rata-rata',
        `${fmtNum(analytics.kpis.avgTempC, '°C', 1)} · RH ${fmtNum(analytics.kpis.avgHumidityPct, '%', 0)}`
      ],
      [
        'Total Kejadian Satwa (Evaluasi)',
        `${fmtInt(analytics.kpis.totalEvents, 'id')} laporan (${fmtInt(analytics.kpis.totalIndividuals, 'id')} ekor)`,
        'Angin Rata-rata & Hujan Kumulatif',
        `${fmtNum(analytics.kpis.avgWindKt, 'kt', 1)} · Hujan ${fmtNum(analytics.kpis.cumulativeRainfallMm, 'mm', 1)}`
      ],
      [
        'Insiden Wildlife Strike (WSR)',
        `${fmtInt(analytics.kpis.totalStrikes, 'id')} kejadian`,
        'Visibilitas Min & Kejadian TS',
        `${fmtNum(analytics.kpis.minVisibilityM, 'm', 0)} · ${fmtInt(analytics.kpis.thunderstormObsCount, 'id')} obs TS`
      ],
      [
        'Event Tertaut Cuaca (Window ±90m)',
        `${fmtInt(analytics.dataQuality.matchedWeatherEvents, 'id')}/${fmtInt(analytics.dataQuality.totalEventsEvaluated, 'id')} (${fmtInt(analytics.dataQuality.matchedActualCount, 'id')} METAR, ${fmtInt(analytics.dataQuality.matchedModelCount, 'id')} NWP)`,
        'Cakupan Koordinat Peta GIS',
        `${fmtInt(analytics.dataQuality.mappedGeoCount, 'id')} titik valid (${fmtInt(analytics.dataQuality.unmappedGeoCount, 'id')} tanpa GPS)`
      ]
    ],
    styles: { fontSize: 7.4, cellPadding: 2.2, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    margin: WBWHI_TABLE_MARGIN
  });
  // @ts-expect-error lastAutoTable populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 36) + 5;

  // Section 2: Runway Wind & Wildlife Exposure
  y = drawSectionHeading(doc, y, '2. PAPARAN ANGIN & AKTIVITAS SATWA PER RUNWAY CGK (07R/25L, 07L/25R, 06/24)');
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [['Runway', 'Headwind', 'Crosswind', 'Status Angin', 'Event ≥10 kt', 'Total Event', 'Strike (WSR)']],
    body: analytics.runwayExposure.map((r) => [
      `${r.runwayId}\n(${r.trueBearings})`,
      fmtNum(r.currentHeadwindKt, 'kt', 1),
      r.currentCrosswindKt !== null ? `${fmtDec(r.currentCrosswindKt, 1, 'id')} kt (${r.crosswindFrom || '-'})` : 'N/A',
      r.windStatus,
      fmtInt(r.historicalHighWindEvents, 'id'),
      fmtInt(r.wildlifeEventsNearRunway, 'id'),
      fmtInt(r.strikesOnRunway, 'id')
    ]),
    styles: { fontSize: 7.2, cellPadding: 2.0, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    margin: WBWHI_TABLE_MARGIN
  });
  // @ts-expect-error lastAutoTable populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 28) + 5;

  // Section 3: Zone 1-6 x Weather Matrix
  y = drawSectionHeading(doc, y, '3. MATRIKS ZONA 1–6 AREA PATROLI WHU TERHADAP KONDISI METEOROLOGI');
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [[
      'Zona Operasional',
      'Event',
      'Ekor',
      'Strike',
      'Saat Hujan',
      'Vis <5 km',
      'Suhu Rata',
      'Angin Rata',
      'Spesies Terbanyak'
    ]],
    body: analytics.zoneMatrix.map((z) => [
      z.zoneLabel,
      String(z.eventsCount),
      z.individualsCount.toLocaleString('id-ID'),
      String(z.strikeCount),
      String(z.rainyEventsCount),
      String(z.lowVisEventsCount),
      fmtNum(z.avgTempC, '°C', 1),
      fmtNum(z.avgWindKt, 'kt', 1),
      z.topSpecies || '-'
    ]),
    styles: { fontSize: 7.0, cellPadding: 1.9, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    margin: WBWHI_TABLE_MARGIN
  });
  // @ts-expect-error lastAutoTable populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 36) + 5;

  // Section 4: Statistical Correlation Highlights
  y = drawSectionHeading(doc, y, '4. KORELASI PARAMETER CUACA (NON-KAUSAL) & PROFIL WAKTU WIB');
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    head: [['Parameter Meteorologi', 'Sampel (n)', 'Pearson r', 'Spearman rho', 'Kecukupan Sampel', 'Rata-rata Saat Kejadian']],
    body: analytics.topCorrelations.map((c) => [
      c.label,
      fmtInt(c.sampleSize, 'id'),
      c.eventPearsonR !== null ? fmtDec(c.eventPearsonR, 3, 'id') : 'N/A',
      c.eventSpearmanRho !== null ? fmtDec(c.eventSpearmanRho, 3, 'id') : 'N/A',
      c.sufficiency,
      fmtNum(c.meanAtEvents, c.unit, 1)
    ]),
    styles: { fontSize: 7.2, cellPadding: 2.0, textColor: [30, 41, 59] },
    headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
    margin: WBWHI_TABLE_MARGIN
  });
  // @ts-expect-error lastAutoTable populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 28) + 5;

  // Section 5: Daily Trend Snapshot (max 31 latest rows)
  const latestDays = analytics.dailyTrends.slice(-31);
  if (latestDays.length > 0) {
    y = drawSectionHeading(doc, y, `5. RINGKASAN TREN HARIAN CUACA & SATWA (${latestDays.length} HARI TERAKHIR)`);
    autoTable(doc, {
      startY: y,
      theme: 'grid',
      head: [['Tanggal (WIB)', 'Obs Cuaca', 'Suhu Rata', 'Angin Rata/Maks', 'Hujan (mm)', 'Event Satwa', 'Total Ekor', 'Strike']],
      body: latestDays.map((d) => [
        d.dateKeyWib,
        String(d.weatherSamples),
        fmtNum(d.avgTempC, '°C', 1),
        `${fmtNum(d.avgWindKt, 'kt', 1)} / ${fmtNum(d.maxWindKt, 'kt', 1)}`,
        fmtNum(d.rainfallTotalMm, 'mm', 1),
        String(d.wildlifeEvents),
        d.wildlifeIndividuals.toLocaleString('id-ID'),
        String(d.strikeCount)
      ]),
      styles: { fontSize: 6.9, cellPadding: 1.7, textColor: [30, 41, 59] },
      headStyles: { fillColor: [241, 245, 249], textColor: [15, 23, 42], fontStyle: 'bold' },
      margin: WBWHI_TABLE_MARGIN
    });
    // @ts-expect-error lastAutoTable populated by jspdf-autotable
    y = (doc.lastAutoTable?.finalY ?? y + 30) + 5;
  }

  // Section 6: Executive Analytical Notes & Source Attribution
  y = drawSectionHeading(doc, y, '6. CATATAN ANALITIS FAKTUAL & ATRIBUSI SUMBER METEOROLOGI');
  autoTable(doc, {
    startY: y,
    theme: 'grid',
    body: [
      ...analytics.executiveNarratives.map((line, i) => [`${i + 1}. ${line}`]),
      [
        `Atribusi Data: Observasi aktual mengutamakan METAR resmi Bandara Soekarno-Hatta (WIII) via AviationWeather.gov/NOAA. Parameter model tambahan dan histori per jam menggunakan Open-Meteo NWP pada koordinat ARP WIII (${fmtDec(-6.1256, 4, 'id')}, ${fmtDec(106.6559, 4, 'id')}). Korelasi statistik bersifat asosiatif dan memerlukan verifikasi lapangan WHU.`
      ]
    ],
    styles: { fontSize: 7.2, cellPadding: 2.3, textColor: [30, 41, 59], overflow: 'linebreak' },
    margin: WBWHI_TABLE_MARGIN
  });

  finalizeCorporatePages(
    doc,
    'ANALITIK CUACA & BAHAYA SATWA (WBWHI WIII)',
    `WBWHI-WIII-${analytics.filtersApplied.days || 'ALL'}`
  );
  return doc;
}

export function exportWbwhiAnalyticsPdf(
  analytics: WbwhiAnalyticsSummaryResponse,
  options?: { periodLabel?: string; operatorName?: string }
): void {
  const doc = buildWbwhiAnalyticsPdfDocument(analytics, options);
  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`WBWHI_Analytics_WIII_${stamp}.pdf`);
}

function escapeCsvField(raw: unknown): string {
  const s = String(raw ?? '');
  // Guard spreadsheet formula evaluation in Excel/Sheets
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function exportWbwhiAnalyticsCsv(analytics: WbwhiAnalyticsSummaryResponse): void {
  const lines: string[] = [];
  lines.push(['LAPORAN ANALITIK WBWHI - BANDARA SOEKARNO-HATTA (CGK / WIII)'].map(escapeCsvField).join(','));
  lines.push(['Waktu Cetak (WIB)', analytics.generatedAtWib].map(escapeCsvField).join(','));
  lines.push(['Observasi Aktual METAR', analytics.dataQuality.actualMetarCount, 'Observasi Model Open-Meteo', analytics.dataQuality.modelOpenMeteoCount].map(escapeCsvField).join(','));
  lines.push('');

  lines.push(['TREN HARIAN CUACA & SATWA'].map(escapeCsvField).join(','));
  lines.push(['Tanggal_WIB', 'Sampel_Cuaca', 'Suhu_Rata_C', 'RH_Rata_%', 'Angin_Rata_KT', 'Angin_Maks_KT', 'Hujan_mm', 'Vis_Min_m', 'Event_Satwa', 'Total_Ekor', 'Strike_WSR', 'Event_Saat_Hujan'].map(escapeCsvField).join(','));
  for (const row of analytics.dailyTrends) {
    lines.push([
      row.dateKeyWib,
      row.weatherSamples,
      row.avgTempC ?? '',
      row.avgHumidityPct ?? '',
      row.avgWindKt ?? '',
      row.maxWindKt ?? '',
      row.rainfallTotalMm ?? '',
      row.minVisibilityM ?? '',
      row.wildlifeEvents,
      row.wildlifeIndividuals,
      row.strikeCount,
      row.rainyEvents
    ].map(escapeCsvField).join(','));
  }

  lines.push('');
  lines.push(['MATRIKS ZONA 1-6'].map(escapeCsvField).join(','));
  lines.push(['Zona', 'Event', 'Ekor', 'Strike', 'Saat_Hujan', 'Vis_Rendah', 'Thunderstorm', 'Suhu_Rata_C', 'Angin_Rata_KT', 'Spesies_Dominan'].map(escapeCsvField).join(','));
  for (const z of analytics.zoneMatrix) {
    lines.push([
      z.zoneLabel,
      z.eventsCount,
      z.individualsCount,
      z.strikeCount,
      z.rainyEventsCount,
      z.lowVisEventsCount,
      z.thunderstormEventsCount,
      z.avgTempC ?? '',
      z.avgWindKt ?? '',
      z.topSpecies ?? ''
    ].map(escapeCsvField).join(','));
  }

  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `WBWHI_Analytics_WIII_${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function exportWbwhiShiftBriefingPdf(
  briefing: WbwhiOperationalBriefingResponse,
  options?: { dutyLabel?: string; operatorName?: string }
): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Corporate Top Navy & Gold Strip
  doc.setFillColor(0, 43, 102);
  doc.rect(0, 0, pageWidth, 2.0, 'F');
  doc.setFillColor(217, 119, 6);
  doc.rect(0, 2.0, pageWidth, 0.7, 'F');

  let y = 9.5;

  try {
    const logoUrl = getSoekarnoHattaLogoDataUrl();
    if (logoUrl) doc.addImage(logoUrl, 'PNG', 14, y - 0.5, 42, 12);
  } catch {}
  try {
    const sealUrl = getAirsideSafetySealDataUrl();
    if (sealUrl) doc.addImage(sealUrl, 'PNG', pageWidth - 28, y - 1, 14, 14);
  } catch {}

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(0, 43, 102);
  doc.text('PT ANGKASA PURA INDONESIA', pageWidth / 2, y + 2.5, { align: 'center' });
  y += 5.2;
  doc.setFontSize(8.2);
  doc.setTextColor(51, 65, 85);
  doc.text('WILDLIFE HAZARD MANAGEMENT UNIT (WHU) · SOEKARNO-HATTA (CGK / WIII)', pageWidth / 2, y, { align: 'center' });
  y += 5;

  doc.setFillColor(240, 249, 255);
  doc.setDrawColor(186, 230, 253);
  doc.setLineWidth(0.35);
  doc.roundedRect(22, y, pageWidth - 44, 7.6, 1.2, 1.2, 'FD');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(3, 105, 161);
  doc.text('BRIEFING OPERASIONAL SHIFT — CUACA & KEAMANAN SATWA', pageWidth / 2, y + 5.1, { align: 'center' });
  y += 10.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Waktu Briefing: ${briefing.generatedAtWib}  |  Event 24J: ${briefing.wildlifeActivitySummary.eventsLast24h} (${briefing.wildlifeActivitySummary.individualsLast24h} ekor)  |  Strike 7H: ${briefing.wildlifeActivitySummary.strikesLast7d}`,
    pageWidth / 2,
    y,
    { align: 'center' }
  );
  if (options?.dutyLabel || options?.operatorName) {
    y += 3.8;
    doc.text(
      [options?.dutyLabel ? `Shift: ${options.dutyLabel}` : '', options?.operatorName ? `Petugas: ${options.operatorName}` : '']
        .filter(Boolean)
        .join('  |  '),
      pageWidth / 2,
      y,
      { align: 'center' }
    );
  }
  y += 4.2;
  doc.setDrawColor(2, 132, 199);
  doc.setLineWidth(0.6);
  doc.line(14, y, pageWidth - 14, y);
  y += 4.5;

  // Section 1: Weather & EWS Snapshot
  y = drawSectionHeading(doc, y, '1. KONDISI METEOROLOGI WIII & OUTLOOK 12 JAM');
  const obs = briefing.actualMetar || briefing.supplementaryModel;
  const obsDesc = obs
    ? `${obs.source === 'METAR_WIII' ? 'METAR Aktual WIII' : 'Open-Meteo Model'}: ${obs.weatherDescription}, Suhu ${fmtNum(
        obs.temperatureC,
        '°C'
      )}, RH ${fmtNum(obs.relativeHumidityPct, '%', 0)}, Angin ${obs.windDirectionCardinal} ${fmtNum(
        obs.windSpeedKt,
        'kt',
        0
      )}, Visibilitas ${fmtNum(obs.visibilityM, 'm', 0)}, QNH ${fmtNum(obs.atmosphericPressureHpa, 'hPa', 0)} (${
        obs.observationTimestampWib
      }).`
    : 'Observasi meteorologi terkini belum tersedia.';

  const lines1 = doc.splitTextToSize(
    toAsciiPdfSafe(`${obsDesc}\nPrakiraan 12J: ${briefing.forecastOutlook12h.summaryText}`),
    pageWidth - 28
  );
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.8);
  doc.setTextColor(30, 41, 59);
  doc.text(lines1, 14, y);
  y += lines1.length * 3.8 + 3;

  // Section 2: Runway Wind Table
  y = drawSectionHeading(doc, y, '2. PAPARAN ANGIN RUNWAY CGK (07R/25L, 07L/25R, 06/24)');
  autoTable(doc, {
    startY: y,
    head: [['Runway', 'Headwind', 'Crosswind', 'Status Angin', 'Event 7H', 'Strike 7H']],
    body: briefing.runwayAdvisories.map((r) => [
      r.runwayLabel,
      r.currentHeadwindKt !== null ? `${r.currentHeadwindKt} kt (${r.primaryEndId})` : 'N/A',
      r.currentCrosswindKt !== null ? `${r.currentCrosswindKt} kt (${r.crosswindFrom || '-'})` : 'N/A',
      r.windStatus,
      String(r.wildlifeEventsNearRunway),
      String(r.strikesOnRunway)
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.2 },
    bodyStyles: { fontSize: 7.1, textColor: [30, 41, 59] },
    margin: WBWHI_TABLE_MARGIN
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // Section 3: Zona 1-6 Focus
  y = drawSectionHeading(doc, y, '3. PRIORITAS PENGAWASAN ZONA 1–6 BERBASIS BUKTI');
  autoTable(doc, {
    startY: y,
    head: [['Zona', 'Prioritas', 'Event 24J', 'Ekor 24J', 'Strike 7H', 'Dasar Bukti Operasional']],
    body: briefing.zoneFocusList.map((z) => [
      z.zoneLabel,
      z.focusTier === 'PRIORITAS_TINGGI' ? 'Tinggi' : z.focusTier === 'PEMANTAUAN_AKTIF' ? 'Aktif' : 'Rutin',
      String(z.eventsLast24h),
      String(z.individualsLast24h),
      String(z.strikesLast7d),
      z.evidenceReasons.join('; ')
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.2 },
    bodyStyles: { fontSize: 7.0, textColor: [30, 41, 59] },
    margin: WBWHI_TABLE_MARGIN
  });
  y = (doc as any).lastAutoTable.finalY + 5;

  // Section 4: Shift Checklist
  y = drawSectionHeading(doc, y, '4. CHECKLIST TINDAKAN MITIGASI & PATROLI SHIFT');
  autoTable(doc, {
    startY: y,
    head: [['No', 'Prioritas', 'Referensi', 'Tindakan Operasional Disarankan']],
    body: briefing.mitigationChecklist.map((c, idx) => [
      String(idx + 1),
      c.priority,
      c.sourceRef,
      c.actionText
    ]),
    theme: 'grid',
    headStyles: { fillColor: [15, 23, 42], textColor: 255, fontSize: 7.2 },
    bodyStyles: { fontSize: 7.1, textColor: [30, 41, 59] },
    margin: WBWHI_TABLE_MARGIN
  });

  finalizeCorporatePages(
    doc,
    'BRIEFING OPERASIONAL SHIFT WBWHI WIII',
    `SHIFT-${new Date().toISOString().slice(0, 10)}`
  );
  const stamp = new Date().toISOString().slice(0, 10);
  doc.save(`WBWHI_Shift_Briefing_WIII_${stamp}.pdf`);
}

