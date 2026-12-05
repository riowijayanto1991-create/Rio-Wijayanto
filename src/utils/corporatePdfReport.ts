/**
 * Corporate PDF Report Engine — PT Angkasa Pura Indonesia (InJourney Airports)
 * Bandar Udara Internasional Soekarno-Hatta (CGK / WIII)
 *
 * Menghasilkan file PDF korporat beresolusi tinggi dengan grafik vektor,
 * kop surat resmi InJourney/AP2, kotak kontrol dokumen, kartu KPI eksekutif,
 * tabel terstruktur anti-potong, dan running header/footer (Halaman X dari Y).
 */

import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getAirsideSafetySealDataUrl, getSoekarnoHattaLogoDataUrl } from './airportAssets';
import { lookupPersonnelNip } from './personnelHelper';
import {
  BASELINE_2025_START_MONTH_INDEX,
  BirdSpeciesStats,
  MONTH_NAMES_INFO
} from '../data/wildlifePopulationAnalyticsData';
import type { MultiYearAnalyticsResult } from './wildlifeAnalyticsCalculator';
import type { MonthlyReportDraftJSON } from '../types/monthlyReportDraft';
import type { MonthlyReportDocument } from '../types';
import { classifyMonthRowData, formatMonthlyCellForReport } from './monthlyReportStatus';

type RGB = [number, number, number];

const CORP = {
  navy: [0, 43, 102] as RGB,         // #002B66 InJourney / AP2 Deep Navy
  navyDark: [15, 23, 42] as RGB,     // #0F172A Slate 900
  sky: [2, 132, 199] as RGB,         // #0284C7 Sky 600
  skyDark: [3, 105, 161] as RGB,     // #0369A1 Sky 700
  gold: [217, 119, 6] as RGB,        // #D97706 Amber 600
  amberLight: [254, 243, 199] as RGB,// #FEF3C7 Amber 100
  emerald: [5, 150, 105] as RGB,     // #059669 Emerald 600
  rose: [225, 29, 72] as RGB,        // #E11D48 Rose 600
  indigo: [79, 70, 229] as RGB,      // #4F46E5 Indigo 600
  slateText: [30, 41, 59] as RGB,    // #1E293B Slate 800
  slateMuted: [100, 116, 139] as RGB,// #64748B Slate 500
  border: [203, 213, 225] as RGB,    // #CBD5E1 Slate 300
  surface: [248, 250, 252] as RGB,   // #F8FAFC Slate 50
  tintSky: [240, 249, 255] as RGB,   // #F0F9FF Sky 50
  white: [255, 255, 255] as RGB
};

const TABLE_MARGIN = { top: 21, right: 14, bottom: 19, left: 14 };

/**
 * Konversi string agar aman dirender font WinAnsi/Helvetica bawaan jsPDF
 * (menghilangkan karakter emoji/Unicode panah/simbol yang memicu glyph rusak).
 */
export function toAsciiPdfSafe(input: string | number | null | undefined): string {
  if (input === null || input === undefined) return '-';
  const raw = String(input);
  return raw
    .replace(/→|➜|➔/g, '->')
    .replace(/←/g, '<-')
    .replace(/≥/g, '>=')
    .replace(/≤/g, '<=')
    .replace(/±/g, '+/-')
    .replace(/×/g, 'x')
    .replace(/…/g, '...')
    .replace(/[—–]/g, '-')
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/•|●/g, '*')
    .replace(/°/g, ' deg ')
    // Strip non-Latin1 emojis / pictographs cleanly
    .replace(/[^\x20-\x7E\xA0-\xFF\n\r\t]/g, '')
    .replace(/ {2,}/g, ' ')
    .trim();
}

export function sanitizePdfFilename(raw: string): string {
  return (raw || 'Dokumen_WHU')
    .normalize('NFKD')
    .replace(/[^\w\s.-]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_');
}

export function buildCorporatePdfFilename(prefix: string, periodLabel: string): string {
  const safePrefix = sanitizePdfFilename(prefix);
  const safePeriod = sanitizePdfFilename(periodLabel);
  const stamp = new Date().toISOString().slice(0, 10);
  return `${safePrefix}_${safePeriod}_${stamp}.pdf`;
}

export function formatIdNumber(val: number | null | undefined, decimals = 0): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '0';
  if (decimals > 0) {
    return val.toLocaleString('id-ID', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
  }
  return Math.round(val).toLocaleString('id-ID');
}

export function formatBaselineCell(
  val: number,
  yearNum: number,
  monthIdx: number,
  options?: { isPreBaselineDash?: boolean }
): string {
  const useDash = options?.isPreBaselineDash ?? true;
  if (useDash && yearNum === 2025 && monthIdx < BASELINE_2025_START_MONTH_INDEX && val === 0) {
    return '-';
  }
  return formatIdNumber(val);
}

/**
 * Menghitung skala sumbu Y yang bersih untuk grafik batang vektor.
 */
export function computeNiceChartAxisMax(values: number[]): { max: number; ticks: number[] } {
  const rawMax = values.reduce((acc, v) => (Number.isFinite(v) && v > acc ? v : acc), 0);
  if (rawMax <= 0) {
    return { max: 10, ticks: [0, 2, 4, 6, 8, 10] };
  }

  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  let niceUnit: number;
  if (normalized <= 1) niceUnit = 1;
  else if (normalized <= 1.2) niceUnit = 1.2;
  else if (normalized <= 1.5) niceUnit = 1.5;
  else if (normalized <= 2) niceUnit = 2;
  else if (normalized <= 2.5) niceUnit = 2.5;
  else if (normalized <= 3) niceUnit = 3;
  else if (normalized <= 4) niceUnit = 4;
  else if (normalized <= 5) niceUnit = 5;
  else if (normalized <= 6) niceUnit = 6;
  else if (normalized <= 8) niceUnit = 8;
  else niceUnit = 10;

  let max = Math.ceil(niceUnit * magnitude);
  if (max < 5) max = 5;
  // Ensure 4 intervals divide evenly if practical
  const step = max / 4;
  const ticks = [0, step, step * 2, step * 3, max].map((t) =>
    step >= 1 ? Math.round(t) : Number(t.toFixed(1))
  );
  return { max, ticks };
}

function getWibDateTimeString(): string {
  try {
    const now = new Date();
    const d = now.toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });
    const t = now.toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit'
    });
    return `${d}, ${t} WIB`;
  } catch {
    return new Date().toISOString().slice(0, 16).replace('T', ' ') + ' WIB';
  }
}

function ensureSpace(doc: jsPDF, y: number, needed: number, topMargin = 21): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed > pageHeight - 20) {
    doc.addPage();
    return topMargin;
  }
  return y;
}

/**
 * Menggambar Kop Surat Korporat PT Angkasa Pura Indonesia + InJourney Airports
 */
function drawCorporateLetterhead(
  doc: jsPDF,
  config: {
    reportTitle: string;
    reportSubtitle: string;
    docNumber: string;
    periodLabel: string;
    standardRef?: string;
    preparedBy?: string;
    printedAtWib?: string;
    classification?: string;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top Corporate Dual Accent Bar (Navy + Gold)
  doc.setFillColor(...CORP.navy);
  doc.rect(0, 0, pageWidth, 2.2, 'F');
  doc.setFillColor(...CORP.gold);
  doc.rect(0, 2.2, pageWidth, 0.8, 'F');

  let y = 7.5;

  // Logos
  try {
    const logoUrl = getSoekarnoHattaLogoDataUrl();
    if (logoUrl) {
      doc.addImage(logoUrl, 'PNG', 14, y - 0.5, 43, 12);
    }
  } catch {
    // Non-browser environment fallback
  }
  try {
    const sealUrl = getAirsideSafetySealDataUrl();
    if (sealUrl) {
      doc.addImage(sealUrl, 'PNG', pageWidth - 28, y - 1, 14, 14);
    }
  } catch {
    // Non-browser environment fallback
  }

  // Corporate Institution Titles
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.setTextColor(...CORP.navy);
  doc.text('PT ANGKASA PURA INDONESIA (PERSERO)', pageWidth / 2, y + 2.5, { align: 'center' });

  y += 5.2;
  doc.setFontSize(8.2);
  doc.setTextColor(...CORP.slateText);
  doc.text('INJOURNEY AIRPORTS - BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK / WIII)', pageWidth / 2, y, {
    align: 'center'
  });

  y += 4.2;
  doc.setFontSize(7.6);
  doc.setTextColor(...CORP.skyDark);
  doc.text('AIRPORT OPERATION, SAFETY & ARFF DIVISION - WILDLIFE HAZARD MANAGEMENT UNIT (WHU)', pageWidth / 2, y, {
    align: 'center'
  });

  y += 5;

  // Corporate Title Banner
  doc.setFillColor(...CORP.navy);
  doc.roundedRect(14, y, pageWidth - 28, 12.5, 1.4, 1.4, 'F');
  doc.setFillColor(...CORP.gold);
  doc.rect(14, y, 2.8, 12.5, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...CORP.white);
  doc.text(toAsciiPdfSafe(config.reportTitle).toUpperCase(), 20, y + 5.3);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.6);
  doc.setTextColor(226, 232, 240);
  doc.text(toAsciiPdfSafe(config.reportSubtitle), 20, y + 9.9);

  y += 14.5;

  // Document Control Metadata Box (2 Rows x 4 Columns)
  const boxW = pageWidth - 28;
  const colW = boxW / 4;
  const metaH = 12;

  doc.setFillColor(...CORP.surface);
  doc.setDrawColor(...CORP.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(14, y, boxW, metaH, 1, 1, 'FD');

  // Vertical dividers
  for (let c = 1; c < 4; c++) {
    doc.line(14 + colW * c, y, 14 + colW * c, y + metaH);
  }

  const metaItems = [
    { label: 'NO. DOKUMEN', value: toAsciiPdfSafe(config.docNumber) },
    { label: 'PERIODE LAPORAN', value: toAsciiPdfSafe(config.periodLabel) },
    { label: 'ACUAN REGULASI', value: toAsciiPdfSafe(config.standardRef || 'ICAO Doc 9137 & KP 326') },
    { label: 'WAKTU CETAK / PENYUSUN', value: `${toAsciiPdfSafe(config.printedAtWib || getWibDateTimeString())}` }
  ];

  metaItems.forEach((item, idx) => {
    const cx = 14 + colW * idx + 2.5;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(item.label, cx, y + 4.1);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...CORP.navyDark);
    const valLines = doc.splitTextToSize(item.value, colW - 5);
    doc.text(valLines[0] || '-', cx, y + 8.9);
  });

  y += metaH + 2.5;

  if (config.preparedBy || config.classification) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...CORP.slateMuted);
    const leftText = config.preparedBy ? `Penyusun / Petugas Dinas: ${toAsciiPdfSafe(config.preparedBy)}` : '';
    const rightText = config.classification ? `Klasifikasi: ${toAsciiPdfSafe(config.classification)}` : 'Klasifikasi: Dokumen Operasional Resmi Bandara';
    if (leftText) doc.text(leftText, 14, y + 2);
    doc.text(rightText, pageWidth - 14, y + 2, { align: 'right' });
    y += 4;
  }

  // Divider Rule
  doc.setDrawColor(...CORP.navy);
  doc.setLineWidth(0.5);
  doc.line(14, y, pageWidth - 14, y);
  return y + 4.5;
}

/**
 * Heading Bab / Bagian Korporat
 */
function drawCorporateSectionHeading(doc: jsPDF, y: number, title: string, accent: RGB = CORP.navy): number {
  const safeY = ensureSpace(doc, y, 16);
  const pageWidth = doc.internal.pageSize.getWidth();
  const width = pageWidth - 28;

  doc.setFillColor(...CORP.surface);
  doc.setDrawColor(...CORP.border);
  doc.setLineWidth(0.25);
  doc.rect(14, safeY, width, 6.4, 'FD');

  doc.setFillColor(...accent);
  doc.rect(14, safeY, 2.6, 6.4, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.4);
  doc.setTextColor(...CORP.navyDark);
  doc.text(toAsciiPdfSafe(title), 19, safeY + 4.4);

  return safeY + 8.5;
}

/**
 * Grid 4 Kartu KPI Eksekutif
 */
function drawKpiCardsRow(
  doc: jsPDF,
  y: number,
  cards: Array<{ title: string; value: string; subtitle: string; accent: RGB }>
): number {
  const safeY = ensureSpace(doc, y, 22);
  const pageWidth = doc.internal.pageSize.getWidth();
  const gap = 3;
  const totalW = pageWidth - 28;
  const cardW = (totalW - gap * (cards.length - 1)) / cards.length;
  const cardH = 18.5;

  cards.forEach((card, idx) => {
    const x = 14 + idx * (cardW + gap);
    doc.setFillColor(...CORP.white);
    doc.setDrawColor(...CORP.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, safeY, cardW, cardH, 1.2, 1.2, 'FD');

    // Left vertical accent bar
    doc.setFillColor(...card.accent);
    doc.rect(x, safeY, 1.8, cardH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(toAsciiPdfSafe(card.title).toUpperCase(), x + 3.6, safeY + 4.4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...CORP.navyDark);
    doc.text(toAsciiPdfSafe(card.value), x + 3.6, safeY + 11.2);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...CORP.slateText);
    const subLine = doc.splitTextToSize(toAsciiPdfSafe(card.subtitle), cardW - 5.5)[0] || '';
    doc.text(subLine, x + 3.6, safeY + 15.8);
  });

  return safeY + cardH + 5;
}

interface VectorBarSeries {
  label: string;
  color: RGB;
  values: number[];
}

/**
 * Grafik Batang Vektor Multi-Seri (12 Bulan / Kustom) Beresolusi Tak Terbatas
 */
function drawGroupedBarChartVector(
  doc: jsPDF,
  y: number,
  options: {
    title: string;
    subtitle?: string;
    categories: string[];
    series: VectorBarSeries[];
    heightMm?: number;
    preBaselineCount?: number; // e.g., 6 for Jan-Jun 2025
    unitLabel?: string;
  }
): number {
  const heightMm = options.heightMm ?? 56;
  const boxH = heightMm + 18;
  const safeY = ensureSpace(doc, y, boxH + 4);
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = pageWidth - 28;

  // Outer card frame
  doc.setFillColor(...CORP.white);
  doc.setDrawColor(...CORP.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(14, safeY, boxW, boxH, 1.2, 1.2, 'FD');

  // Header strip inside chart card
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...CORP.navyDark);
  doc.text(toAsciiPdfSafe(options.title), 18, safeY + 5.5);

  if (options.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(toAsciiPdfSafe(options.subtitle), 18, safeY + 9.3);
  }

  // Legend top-right
  let legendX = pageWidth - 18;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  for (let sIdx = options.series.length - 1; sIdx >= 0; sIdx--) {
    const s = options.series[sIdx];
    const lbl = toAsciiPdfSafe(s.label);
    const textW = doc.getTextWidth(lbl);
    legendX -= textW;
    doc.setTextColor(...CORP.slateText);
    doc.text(lbl, legendX, safeY + 5.5);
    legendX -= 4.2;
    doc.setFillColor(...s.color);
    doc.roundedRect(legendX, safeY + 3.1, 2.8, 2.8, 0.4, 0.4, 'F');
    legendX -= 5;
  }

  // Plot area
  const plotLeft = 29;
  const plotRight = pageWidth - 18;
  const plotTop = safeY + 14;
  const plotBottom = safeY + boxH - 8.5;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const allValues = options.series.flatMap((s) => s.values);
  const { max, ticks } = computeNiceChartAxisMax(allValues);

  // Shade pre-baseline region if specified (e.g., Jan-Jun 2025)
  const catCount = Math.max(1, options.categories.length);
  const groupW = plotW / catCount;

  if (options.preBaselineCount && options.preBaselineCount > 0) {
    const preW = groupW * Math.min(options.preBaselineCount, catCount);
    doc.setFillColor(241, 245, 249);
    doc.rect(plotLeft, plotTop, preW, plotH, 'F');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.2);
    doc.setTextColor(148, 163, 184);
    doc.text('Pra-Baseline (Mulai Juli 2025)', plotLeft + preW / 2, plotTop + plotH / 2, { align: 'center' });
  }

  // Horizontal gridlines & Y ticks
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.3);
  ticks.forEach((tickVal) => {
    const ratio = tickVal / max;
    const lineY = plotBottom - ratio * plotH;
    doc.setDrawColor(tickVal === 0 ? 100 : 226, tickVal === 0 ? 116 : 232, tickVal === 0 ? 139 : 240);
    doc.setLineWidth(tickVal === 0 ? 0.35 : 0.2);
    doc.line(plotLeft, lineY, plotRight, lineY);

    doc.setTextColor(...CORP.slateMuted);
    doc.text(formatIdNumber(tickVal), plotLeft - 2, lineY + 1, { align: 'right' });
  });

  // Left axis spine
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(plotLeft, plotTop, plotLeft, plotBottom);

  // Unit caption on Y axis top
  if (options.unitLabel) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(toAsciiPdfSafe(options.unitLabel), plotLeft - 2, plotTop - 2, { align: 'right' });
  }

  // Draw grouped bars
  const seriesCount = Math.max(1, options.series.length);
  const innerPad = groupW * 0.16;
  const usableGroupW = groupW - innerPad * 2;
  const barGap = seriesCount > 1 ? 0.8 : 0;
  const barW = Math.min(8.5, Math.max(1.8, (usableGroupW - barGap * (seriesCount - 1)) / seriesCount));
  const clusterW = barW * seriesCount + barGap * (seriesCount - 1);

  options.categories.forEach((cat, cIdx) => {
    const groupCenterX = plotLeft + cIdx * groupW + groupW / 2;
    const clusterStartX = groupCenterX - clusterW / 2;

    options.series.forEach((s, sIdx) => {
      const val = Number(s.values[cIdx] || 0);
      const barH = Math.max(0, (val / max) * plotH);
      const bx = clusterStartX + sIdx * (barW + barGap);
      const by = plotBottom - barH;

      if (val > 0 && barH > 0.2) {
        doc.setFillColor(...s.color);
        doc.rect(bx, by, barW, barH, 'F');

        // Value label above bar if there's enough space and not overcrowded
        if (seriesCount <= 2 || val > max * 0.08) {
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(seriesCount === 1 ? 6.4 : 5.4);
          doc.setTextColor(...CORP.navyDark);
          const lbl = val >= 1000 ? `${(val / 1000).toFixed(1)}k` : String(Math.round(val));
          doc.text(lbl, bx + barW / 2, Math.max(plotTop + 2, by - 1), { align: 'center' });
        }
      }
    });

    // X axis month label
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(...CORP.slateText);
    doc.text(toAsciiPdfSafe(cat), groupCenterX, plotBottom + 4.2, { align: 'center' });
  });

  return safeY + boxH + 5;
}

/**
 * Grafik Batang Horizontal Vektor untuk Top Spesies Burung
 */
function drawHorizontalSpeciesChartVector(
  doc: jsPDF,
  y: number,
  speciesList: BirdSpeciesStats[]
): number {
  const topList = speciesList.slice(0, 10);
  if (topList.length === 0) return y;

  const rowH = 6.2;
  const boxH = 18 + topList.length * rowH;
  const safeY = ensureSpace(doc, y, boxH + 4);
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = pageWidth - 28;

  doc.setFillColor(...CORP.white);
  doc.setDrawColor(...CORP.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(14, safeY, boxW, boxH, 1.2, 1.2, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...CORP.navyDark);
  doc.text('GRAFIK TOP 10 POPULASI SPESIES BURUNG AIRSIDE (2025 BASELINE VS 2026 SISTEM)', 18, safeY + 5.5);

  // Legend
  doc.setFillColor(...CORP.gold);
  doc.rect(pageWidth - 78, safeY + 3.2, 2.8, 2.8, 'F');
  doc.setFontSize(6.5);
  doc.setTextColor(...CORP.slateText);
  doc.text('2025 (Jul-Des)', pageWidth - 74, safeY + 5.4);

  doc.setFillColor(...CORP.sky);
  doc.rect(pageWidth - 46, safeY + 3.2, 2.8, 2.8, 'F');
  doc.text('2026 (Sistem)', pageWidth - 42, safeY + 5.4);

  const labelColW = 46;
  const barStartX = 18 + labelColW;
  const barMaxW = pageWidth - 18 - barStartX - 18;
  const maxPop = Math.max(
    1,
    ...topList.flatMap((s) => [s.populasi2025, s.populasi2026])
  );

  let ry = safeY + 11.5;
  topList.forEach((sp, idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(...CORP.surface);
      doc.rect(15.5, ry - 1.2, boxW - 3, rowH, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(...CORP.navyDark);
    const shortName =
      sp.namaIndonesia.length > 26 ? `${sp.namaIndonesia.slice(0, 24)}...` : sp.namaIndonesia;
    doc.text(toAsciiPdfSafe(shortName), 18, ry + 2.6);

    const w25 = (sp.populasi2025 / maxPop) * barMaxW;
    const w26 = (sp.populasi2026 / maxPop) * barMaxW;

    doc.setFillColor(...CORP.gold);
    if (w25 > 0) doc.rect(barStartX, ry - 0.3, Math.max(0.8, w25), 2.1, 'F');

    doc.setFillColor(...CORP.sky);
    if (w26 > 0) doc.rect(barStartX, ry + 2.1, Math.max(0.8, w26), 2.1, 'F');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6);
    doc.setTextColor(...CORP.slateMuted);
    const rightVal = `${formatIdNumber(sp.populasi2025)} / ${formatIdNumber(sp.populasi2026)}`;
    doc.text(rightVal, pageWidth - 17, ry + 2.6, { align: 'right' });

    ry += rowH;
  });

  return safeY + boxH + 5;
}

/**
 * Blok Tanda Tangan Resmi Korporat (2 Kolom)
 */
function drawCorporateSignOffBlock(
  doc: jsPDF,
  y: number,
  config: {
    locationDate: string;
    leftRole: string;
    leftTitle: string;
    leftName: string;
    leftNip?: string;
    rightRole: string;
    rightTitle: string;
    rightName: string;
    rightNip?: string;
  }
): number {
  const safeY = ensureSpace(doc, y, 48);
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = (pageWidth - 28 - 8) / 2;
  const boxH = 38;

  // Date Header Right
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(...CORP.slateText);
  doc.text(toAsciiPdfSafe(config.locationDate), pageWidth - 14, safeY + 2, { align: 'right' });

  const boxY = safeY + 5;

  const boxes = [
    {
      x: 14,
      role: config.leftRole,
      title: config.leftTitle,
      name: config.leftName,
      nip: config.leftNip || lookupPersonnelNip(config.leftName, 'supervisor'),
      accent: CORP.navy
    },
    {
      x: 14 + boxW + 8,
      role: config.rightRole,
      title: config.rightTitle,
      name: config.rightName,
      nip: config.rightNip || lookupPersonnelNip(config.rightName, 'officer'),
      accent: CORP.sky
    }
  ];

  boxes.forEach((b) => {
    doc.setFillColor(...CORP.white);
    doc.setDrawColor(...CORP.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(b.x, boxY, boxW, boxH, 1.2, 1.2, 'FD');

    doc.setFillColor(...CORP.surface);
    doc.roundedRect(b.x, boxY, boxW, 6.5, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...b.accent);
    doc.text(toAsciiPdfSafe(b.role).toUpperCase(), b.x + 3.5, boxY + 4.4);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(...CORP.slateText);
    doc.text(toAsciiPdfSafe(b.title), b.x + 3.5, boxY + 10.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.4);
    doc.setTextColor(...CORP.navyDark);
    doc.text(`( ${toAsciiPdfSafe(b.name)} )`, b.x + 3.5, boxY + 29.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.1);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(`NIP. ${toAsciiPdfSafe(b.nip)}`, b.x + 3.5, boxY + 34);
  });

  return boxY + boxH + 4;
}

/**
 * Finalisasi Running Header (Hal 2+) dan Running Footer Korporat di Setiap Halaman
 */
export function finalizeCorporatePages(
  doc: jsPDF,
  runningTitle: string,
  docNumber: string
): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (i > 1) {
      // Subtle top corporate accent strip
      doc.setFillColor(...CORP.navy);
      doc.rect(0, 0, pageWidth, 1.4, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.2);
      doc.setTextColor(...CORP.navy);
      doc.text('PT ANGKASA PURA INDONESIA - BANDARA INTERNASIONAL SOEKARNO-HATTA (WIII)', 14, 9.5);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...CORP.slateMuted);
      doc.text(`${toAsciiPdfSafe(runningTitle)} | ${toAsciiPdfSafe(docNumber)}`, pageWidth - 14, 9.5, {
        align: 'right'
      });

      doc.setDrawColor(...CORP.border);
      doc.setLineWidth(0.25);
      doc.line(14, 12.2, pageWidth - 14, 12.2);
    }

    // Running Footer on every page
    const footerY = pageHeight - 11.5;
    doc.setDrawColor(...CORP.border);
    doc.setLineWidth(0.25);
    doc.line(14, footerY - 2.5, pageWidth - 14, footerY - 2.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(
      'Dokumen Resmi Airside Safety & Wildlife Hazard Management (ICAO Doc 9137 Part 3 / KP 326)',
      14,
      footerY + 1.8
    );

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(...CORP.navy);
    doc.text(`Halaman ${i} dari ${totalPages}`, pageWidth - 14, footerY + 1.8, { align: 'right' });
  }
}

// ============================================================================
// 1. LAPORAN EKSEKUTIF STATISTIK, GRAFIK & ANALITIK POPULASI/STRIKE (PDF)
// ============================================================================

export interface WildlifeOperationalPdfRow {
  monthIndex: number;
  monthName: string;
  shortMonth: string;
  totalStrike: number;
  strikeWithDamage: number;
  strikeNoDamage: number;
  totalOccurrence: number;
  totalPatroli: number;
  totalSatwa: number;
  notes?: string;
}

export interface ExportWildlifeOperationalPdfParams {
  selectedYear: string;
  officerName?: string;
  metricFocus?: 'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi';
  rows: WildlifeOperationalPdfRow[];
  analytics?: MultiYearAnalyticsResult;
  includeMultiYearAndSpecies?: boolean;
}

export function exportWildlifeOperationalCorporatePDF(params: ExportWildlifeOperationalPdfParams): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const yearNum = Number(params.selectedYear) || 2026;
  const isBaseline2025 = yearNum === 2025;
  const periodLabel = isBaseline2025
    ? 'Juli - Desember 2025 (Baseline Historis 2025)'
    : `Januari - Desember ${yearNum}`;
  const docNumber = `WHU-CORP-STAT/${yearNum}/CGK-01`;

  let y = drawCorporateLetterhead(doc, {
    reportTitle: `LAPORAN EKSEKUTIF PENGENDALIAN BAHAYA SATWA TAHUN ${yearNum}`,
    reportSubtitle:
      'Rekapitulasi Wildlife Strike (WSR), Occurrence (WHR), Patroli (WOR), Populasi Satwa & Perbandingan Multi-Tahun',
    docNumber,
    periodLabel,
    preparedBy: params.officerName || 'Petugas Unit WHU',
    classification: 'Dokumen Resmi Korporat - Airside Safety'
  });

  // Compute totals from active rows
  const totals = params.rows.reduce(
    (acc, r) => {
      acc.strikes += r.totalStrike;
      acc.damage += r.strikeWithDamage;
      acc.noDamage += r.strikeNoDamage;
      acc.occ += r.totalOccurrence;
      acc.patrol += r.totalPatroli;
      acc.satwa += r.totalSatwa;
      return acc;
    },
    { strikes: 0, damage: 0, noDamage: 0, occ: 0, patrol: 0, satwa: 0 }
  );

  // Baseline notice for 2025
  if (isBaseline2025) {
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.setFillColor(...CORP.amberLight);
    doc.setDrawColor(...CORP.gold);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, y, pageWidth - 28, 8.5, 1, 1, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.2);
    doc.setTextColor(146, 64, 14);
    doc.text(
      'CATATAN BASELINE 2025: Pencatatan historis Populasi Satwa, Wildlife Strike, dan Occurrence tahun 2025 dimulai efektif bulan Juli 2025 (Periode Jan - Jun 2025 berstatus Pra-Baseline).',
      17,
      y + 5.3
    );
    y += 11.5;
  }

  // Section 1: KPI Executive Summary Cards
  y = drawCorporateSectionHeading(doc, y, `1. RINGKASAN EKSEKUTIF KINERJA KESELAMATAN SATWA TAHUN ${yearNum}`);

  const damagePct = totals.strikes > 0 ? ((totals.damage / totals.strikes) * 100).toFixed(1) : '0.0';
  y = drawKpiCardsRow(doc, y, [
    {
      title: 'Wildlife Strike (WSR)',
      value: formatIdNumber(totals.strikes),
      subtitle: `${formatIdNumber(totals.damage)} kerusakan (${damagePct}%)`,
      accent: CORP.rose
    },
    {
      title: 'Occurrence (WHR)',
      value: formatIdNumber(totals.occ),
      subtitle: isBaseline2025 ? 'Periode aktif Jul-Des' : 'Laporan bahaya satwa',
      accent: CORP.gold
    },
    {
      title: 'Patroli / Inspeksi (WOR)',
      value: formatIdNumber(totals.patrol),
      subtitle: 'Giat penyisiran airside',
      accent: CORP.indigo
    },
    {
      title: 'Populasi Satwa Teramati',
      value: `${formatIdNumber(totals.satwa)} ekor`,
      subtitle: 'Akumulasi pantauan tahunan',
      accent: CORP.sky
    }
  ]);

  // Section 2: Native Vector Bar Charts
  y = drawCorporateSectionHeading(doc, y, `2. VISUALISASI GRAFIK BATANG OPERASIONAL BULANAN (${yearNum})`);

  const categories = params.rows.map((r) => r.shortMonth);
  const preBaseline = isBaseline2025 ? BASELINE_2025_START_MONTH_INDEX : 0;

  y = drawGroupedBarChartVector(doc, y, {
    title: `Grafik Insiden Wildlife Strike & Occurrence (WHR) Tahun ${yearNum}`,
    subtitle: isBaseline2025
      ? 'Data aktif Juli - Desember 2025 (Jan - Jun pra-baseline)'
      : 'Perbandingan bulanan kejadian strike, kerusakan pesawat, dan occurrence',
    categories,
    preBaselineCount: preBaseline,
    unitLabel: 'Kejadian',
    heightMm: 50,
    series: [
      {
        label: 'Total Strike (WSR)',
        color: CORP.sky,
        values: params.rows.map((r) => r.totalStrike)
      },
      {
        label: 'Ada Kerusakan',
        color: CORP.rose,
        values: params.rows.map((r) => r.strikeWithDamage)
      },
      {
        label: 'Occurrence (WHR)',
        color: CORP.gold,
        values: params.rows.map((r) => r.totalOccurrence)
      }
    ]
  });

  y = drawGroupedBarChartVector(doc, y, {
    title: `Grafik Dinamika Populasi Satwa Liar Teramati Tahun ${yearNum}`,
    subtitle: 'Jumlah individu satwa liar teramati per bulan di area sisi udara CGK / WIII',
    categories,
    preBaselineCount: preBaseline,
    unitLabel: 'Ekor',
    heightMm: 46,
    series: [
      {
        label: 'Populasi Satwa (Ekor)',
        color: CORP.emerald,
        values: params.rows.map((r) => r.totalSatwa)
      }
    ]
  });

  // Section 3: Full 12-Month Table
  y = drawCorporateSectionHeading(doc, y, `3. TABEL REKAPITULASI DATA OPERASIONAL BULANAN (${yearNum})`);

  const tableBody = params.rows.map((r) => {
    const isPre = isBaseline2025 && r.monthIndex < BASELINE_2025_START_MONTH_INDEX;
    const seasonInfo = MONTH_NAMES_INFO[r.monthIndex]?.weather || '-';
    const meta = classifyMonthRowData(r, yearNum);
    return [
      toAsciiPdfSafe(r.monthName),
      !meta.hasData
        ? toAsciiPdfSafe(meta.emptyPlaceholder)
        : toAsciiPdfSafe(seasonInfo),
      formatMonthlyCellForReport(r.totalStrike, meta),
      formatMonthlyCellForReport(r.strikeWithDamage, meta),
      formatMonthlyCellForReport(r.strikeNoDamage, meta),
      formatMonthlyCellForReport(r.totalOccurrence, meta),
      formatMonthlyCellForReport(r.totalPatroli, meta),
      formatMonthlyCellForReport(r.totalSatwa, meta),
      toAsciiPdfSafe(r.notes || (isPre ? meta.noteFallback : meta.hasData ? '-' : meta.noteFallback))
    ];
  });

  tableBody.push([
    'TOTAL / AKUMULASI',
    isBaseline2025 ? 'Baseline Jul-Des 2025' : `Tahun Penuh ${yearNum}`,
    formatIdNumber(totals.strikes),
    formatIdNumber(totals.damage),
    formatIdNumber(totals.noDamage),
    formatIdNumber(totals.occ),
    formatIdNumber(totals.patrol),
    formatIdNumber(totals.satwa),
    '-'
  ]);

  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      'Bulan',
      'Kondisi / Status',
      'Total\nStrike',
      'Ada\nDamage',
      'Tanpa\nDamage',
      'WHR\n(Occ)',
      'Patroli\n(WOR)',
      'Populasi\n(Ekor)',
      'Keterangan'
    ]],
    body: tableBody,
    styles: {
      fontSize: 7.0,
      cellPadding: 1.9,
      textColor: CORP.slateText,
      lineColor: CORP.border,
      lineWidth: 0.2,
      valign: 'middle'
    },
    headStyles: {
      fillColor: CORP.navy,
      textColor: CORP.white,
      fontStyle: 'bold',
      fontSize: 6.9,
      halign: 'center'
    },
    alternateRowStyles: {
      fillColor: CORP.surface
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 20 },
      1: { cellWidth: 30 },
      2: { halign: 'right', fontStyle: 'bold', cellWidth: 13 },
      3: { halign: 'right', cellWidth: 13 },
      4: { halign: 'right', cellWidth: 13 },
      5: { halign: 'right', cellWidth: 13 },
      6: { halign: 'right', cellWidth: 14 },
      7: { halign: 'right', fontStyle: 'bold', cellWidth: 18 },
      8: { cellWidth: 'auto' }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === tableBody.length - 1) {
        data.cell.styles.fillColor = [224, 242, 254];
        data.cell.styles.textColor = CORP.navy;
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });

  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 60) + 6;

  // Optional Section 4 & 5: Multi-Year Comparison & Species Analysis
  if (params.includeMultiYearAndSpecies !== false && params.analytics) {
    const { yearlyTotals, comparisonByMonth, speciesStats } = params.analytics;

    y = drawCorporateSectionHeading(
      doc,
      y,
      '4. ANALISIS PERBANDINGAN MULTI-TAHUN (2025 BASELINE JUL-DES VS 2026 SISTEM VS 2027 TARGET SPI)'
    );

    y = drawGroupedBarChartVector(doc, y, {
      title: 'Perbandingan Tren Wildlife Strike Bulanan (2025 Baseline vs 2026 Sistem vs 2027 Target SPI)',
      subtitle: `Rate Strike per 10.000 Movement: 2025 = ${yearlyTotals.year2025.strikeRate.toFixed(2)} | 2026 = ${yearlyTotals.year2026.strikeRate.toFixed(2)} | 2027 Target = ${yearlyTotals.year2027.strikeRate.toFixed(2)}`,
      categories: comparisonByMonth.map((m) => m.monthShort),
      unitLabel: 'Strike',
      heightMm: 46,
      series: [
        {
          label: '2025 (Baseline Jul-Des)',
          color: CORP.gold,
          values: comparisonByMonth.map((m) => m.strikes2025)
        },
        {
          label: '2026 (Realisasi & Sistem)',
          color: CORP.sky,
          values: comparisonByMonth.map((m) => m.strikes2026)
        },
        {
          label: '2027 (Target SPI)',
          color: CORP.emerald,
          values: comparisonByMonth.map((m) => m.strikes2027)
        }
      ]
    });

    autoTable(doc, {
      startY: y,
      margin: TABLE_MARGIN,
      theme: 'grid',
      head: [[
        'Bulan',
        '2025\nStrike',
        '2025\nWHR',
        '2025\nPopulasi',
        '2026\nStrike',
        '2026\nWHR',
        '2026\nPopulasi',
        '2027\nTarget Strike',
        '2027\nTarget Pop.'
      ]],
      body: [
        ...comparisonByMonth.map((m) => [
          toAsciiPdfSafe(m.monthName),
          formatBaselineCell(m.strikes2025, 2025, m.monthIndex),
          formatBaselineCell(m.occurrences2025, 2025, m.monthIndex),
          formatBaselineCell(m.birds2025, 2025, m.monthIndex),
          formatIdNumber(m.strikes2026),
          formatIdNumber(m.occurrences2026),
          formatIdNumber(m.birds2026),
          formatIdNumber(m.strikes2027),
          formatIdNumber(m.birds2027)
        ]),
        [
          'TOTAL TAHUNAN',
          formatIdNumber(yearlyTotals.year2025.strikes),
          formatIdNumber(yearlyTotals.year2025.occurrences),
          formatIdNumber(yearlyTotals.year2025.birds),
          formatIdNumber(yearlyTotals.year2026.strikes),
          formatIdNumber(yearlyTotals.year2026.occurrences),
          formatIdNumber(yearlyTotals.year2026.birds),
          formatIdNumber(yearlyTotals.year2027.strikes),
          formatIdNumber(yearlyTotals.year2027.birds)
        ]
      ],
      styles: { fontSize: 6.8, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
      headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold', halign: 'center', fontSize: 6.7 },
      alternateRowStyles: { fillColor: CORP.surface },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 24 },
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right' },
        6: { halign: 'right' },
        7: { halign: 'right' },
        8: { halign: 'right' }
      },
      didParseCell: (data) => {
        if (data.section === 'body' && data.row.index === 12) {
          data.cell.styles.fillColor = [224, 242, 254];
          data.cell.styles.textColor = CORP.navy;
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });

    // @ts-expect-error populated by jspdf-autotable
    y = (doc.lastAutoTable?.finalY ?? y + 55) + 6;

    // Section 5: Species Composition & Risk Matrix
    if (speciesStats && speciesStats.length > 0) {
      y = drawCorporateSectionHeading(doc, y, '5. PROFIL POPULASI SPESIES BURUNG AIRSIDE & STRATEGI MITIGASI');
      y = drawHorizontalSpeciesChartVector(doc, y, speciesStats);

      autoTable(doc, {
        startY: y,
        margin: TABLE_MARGIN,
        theme: 'grid',
        head: [[
          'Spesies (Nama Indonesia / Latin)',
          'Risiko',
          'Bobot',
          'Pop. 2025\n(Jul-Des)',
          'Pop. 2026',
          'Strike\n25/26',
          'Mitigasi Utama WHU'
        ]],
        body: speciesStats.map((sp) => [
          `${toAsciiPdfSafe(sp.namaIndonesia)}\n(${toAsciiPdfSafe(sp.namaLatin)})`,
          sp.kategoriRisiko,
          `${sp.bobotRataRataGram} g`,
          formatIdNumber(sp.populasi2025),
          formatIdNumber(sp.populasi2026),
          `${sp.strikes2025} / ${sp.strikes2026}`,
          toAsciiPdfSafe(sp.deskripsiMitigasi)
        ]),
        styles: {
          fontSize: 6.7,
          cellPadding: 1.8,
          textColor: CORP.slateText,
          lineColor: CORP.border,
          lineWidth: 0.2,
          overflow: 'linebreak'
        },
        headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold', fontSize: 6.7 },
        alternateRowStyles: { fillColor: CORP.surface },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 38 },
          1: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
          2: { halign: 'right', cellWidth: 14 },
          3: { halign: 'right', cellWidth: 16 },
          4: { halign: 'right', cellWidth: 16 },
          5: { halign: 'center', cellWidth: 15 },
          6: { cellWidth: 'auto' }
        }
      });

      // @ts-expect-error populated by jspdf-autotable
      y = (doc.lastAutoTable?.finalY ?? y + 40) + 6;
    }
  }

  // Corporate Sign-Off
  y = drawCorporateSignOffBlock(doc, y, {
    locationDate: `Tangerang (Bandara CGK / WIII), ${new Date().toLocaleDateString('id-ID', {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    })}`,
    leftRole: 'DISAHKAN / DIVERIFIKASI OLEH',
    leftTitle: 'Wildlife Hazard Management Supervisor / Lead',
    leftName: 'RACHMADITYA',
    rightRole: 'DISUSUN OLEH',
    rightTitle: 'Petugas Pelaporan & Analitik Unit WHU',
    rightName: params.officerName || 'Petugas Unit WHU'
  });

  finalizeCorporatePages(
    doc,
    `LAPORAN STATISTIK & GRAFIK WHU TAHUN ${yearNum}`,
    docNumber
  );

  const fileName = buildCorporatePdfFilename('Laporan_Eksekutif_WHU_CGK', params.selectedYear);
  doc.save(fileName);
  return fileName;
}

// ============================================================================
// 2. LAPORAN BULANAN RESMI WHMS LENGKAP — 12 BAB (DARI MONTHLY DRAFT MODAL)
// ============================================================================

export function exportMonthlyDraftCorporatePDF(draft: MonthlyReportDraftJSON): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const info = draft.documentInfo;

  let y = drawCorporateLetterhead(doc, {
    reportTitle: info.judul || 'LAPORAN BULANAN PROGRAM PENGELOLAAN BAHAYA SATWA LIAR',
    reportSubtitle: `${info.subJudul} - ${info.instansi}`,
    docNumber: info.nomorDokumen,
    periodLabel: `${info.periodeBulan} ${info.periodeTahun}`,
    standardRef: 'ICAO Annex 14, Doc 9137 Part 3 & KP 434',
    preparedBy: info.dibuatOleh,
    printedAtWib: info.tanggalPenerbitan,
    classification: 'Laporan Bulanan Resmi Bandara'
  });

  // Executive KPI Summary
  const strikeCount = draft.wildlifeStrikePeriodeBerjalan.daftarStrike.length;
  const strikeDamage = draft.wildlifeStrikePeriodeBerjalan.daftarStrike.filter(
    (s) => s.kerusakanPesawat === 'Yes'
  ).length;
  const occCount = draft.laporanKejadianBahayaSatwaLiar.daftarOccurrence.length;

  y = drawKpiCardsRow(doc, y, [
    {
      title: 'Populasi Satwa Bulanan',
      value: `${formatIdNumber(draft.populasiSatwaLiar.totalPopulasiBulanan)} ekor`,
      subtitle: `${draft.populasiSatwaLiar.populasiBulanan.length} spesies terpantau`,
      accent: CORP.sky
    },
    {
      title: 'Wildlife Strike (WSR)',
      value: `${formatIdNumber(strikeCount)} kasus`,
      subtitle: `${strikeDamage} kerusakan pesawat`,
      accent: CORP.rose
    },
    {
      title: 'Occurrence (WHR)',
      value: `${formatIdNumber(occCount)} laporan`,
      subtitle: `${draft.logWildlifeHazardDaily.daftarLogHarian.length} hari inspeksi harian`,
      accent: CORP.gold
    },
    {
      title: 'Habitat & Lethal Control',
      value: `${formatIdNumber(draft.monitoringPengelolaanHabitat.totalLuasHektar, 1)} Ha`,
      subtitle: `${formatIdNumber(draft.dataLethalBulanBerjalan.totalPelumpuhanHewan)} ekor lethal control`,
      accent: CORP.emerald
    }
  ]);

  // BAB 1: DATA BANDAR UDARA
  const ap = draft.dataBandarUdara;
  y = drawCorporateSectionHeading(doc, y, 'BAB 1. DATA UMUM BANDAR UDARA INTERNASIONAL SOEKARNO-HATTA (CGK / WIII)');
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['Parameter Bandara', 'Spesifikasi Resmi', 'Parameter Bandara', 'Spesifikasi Resmi']],
    body: [
      ['Nama Bandara', toAsciiPdfSafe(ap.namaBandara), 'Penyelenggara', toAsciiPdfSafe(ap.penyelenggara)],
      ['Lokasi / Provinsi', toAsciiPdfSafe(ap.lokasi), 'Koordinat ARP', `${toAsciiPdfSafe(ap.koordinatARP.latitude)}, ${toAsciiPdfSafe(ap.koordinatARP.longitude)}`],
      ['Kode Referensi', toAsciiPdfSafe(ap.kodeReferensiBandarUdara), 'Kategori PKP-PK', toAsciiPdfSafe(ap.kategoriPKPPK)],
      ['Pesawat Terkritis', toAsciiPdfSafe(ap.tipePesawatUdaraTerkritis), 'Jam Operasi', toAsciiPdfSafe(ap.jamOperasi)],
      ['No. Sertifikat (SBU)', toAsciiPdfSafe(ap.nomorSertifikatBandarUdara), 'Status Penggunaan', toAsciiPdfSafe(ap.statusPenggunaan)]
    ],
    styles: { fontSize: 7.0, cellPadding: 1.9, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold', fontSize: 7.0 },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: CORP.surface, cellWidth: 32 },
      1: { cellWidth: 59 },
      2: { fontStyle: 'bold', fillColor: CORP.surface, cellWidth: 32 },
      3: { cellWidth: 59 }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 32) + 4;

  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['Runway', 'Dimensi', 'Nilai PCR / PCN', 'Permukaan']],
    body: ap.dimensiRunway.map((rw) => [
      toAsciiPdfSafe(rw.runway),
      toAsciiPdfSafe(rw.dimensi),
      toAsciiPdfSafe(rw.pcr),
      toAsciiPdfSafe(rw.surface)
    ]),
    styles: { fontSize: 7.0, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    headStyles: { fillColor: CORP.skyDark, textColor: CORP.white, fontStyle: 'bold', fontSize: 7.0 },
    alternateRowStyles: { fillColor: CORP.surface }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 25) + 5;

  // BAB 2: DATA PERSONEL SDM
  y = drawCorporateSectionHeading(
    doc,
    y,
    `BAB 2. DATA PERSONEL UNIT WILDLIFE HAZARD MANAGEMENT (${draft.dataPersonel.rangkumanKondisiSDM.totalKekuatan} PERSONEL)`
  );
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['No', 'Nama Personel', 'NIP', 'Grade', 'Jabatan', 'Status']],
    body: draft.dataPersonel.daftarPersonel.map((p) => [
      String(p.no),
      toAsciiPdfSafe(p.namaPersonel),
      toAsciiPdfSafe(p.nip),
      String(p.grade),
      toAsciiPdfSafe(p.jabatan),
      p.keterangan
    ]),
    styles: { fontSize: 6.9, cellPadding: 1.7, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold', fontSize: 6.9 },
    alternateRowStyles: { fillColor: CORP.surface },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { fontStyle: 'bold', cellWidth: 42 },
      2: { cellWidth: 28 },
      3: { halign: 'center', cellWidth: 12 },
      4: { cellWidth: 'auto' },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 24 }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 40) + 4;

  const sdm = draft.dataPersonel.rangkumanKondisiSDM;
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    body: [
      [`Rangkuman SDM (Organik: ${sdm.totalOrganik}, Perbantuan: ${sdm.totalPerbantuan}, Rasio Perbantuan: ${sdm.rasioPerbantuanPersen}%):`],
      [toAsciiPdfSafe(sdm.poinA)],
      [toAsciiPdfSafe(sdm.poinB)],
      [toAsciiPdfSafe(sdm.poinC)]
    ],
    styles: { fontSize: 7.0, cellPadding: 2.0, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    didParseCell: (data) => {
      if (data.row.index === 0) {
        data.cell.styles.fillColor = CORP.surface;
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 24) + 5;

  // BAB 3: INVENTARIS PERALATAN
  y = drawCorporateSectionHeading(doc, y, 'BAB 3. DATA INVENTARIS PERALATAN OPERASIONAL WHU');
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['No', 'Nama Peralatan', 'Jumlah', 'Satuan', 'Merk / Spesifikasi', 'Kondisi']],
    body: draft.dataInventarisPeralatan.daftarPeralatan.map((eq) => [
      String(eq.no),
      toAsciiPdfSafe(eq.namaBarang),
      String(eq.jumlah),
      toAsciiPdfSafe(eq.satuan),
      toAsciiPdfSafe(eq.merkJenis),
      eq.keteranganKondisi
    ]),
    styles: { fontSize: 6.9, cellPadding: 1.7, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold', fontSize: 6.9 },
    alternateRowStyles: { fillColor: CORP.surface },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { fontStyle: 'bold', cellWidth: 44 },
      2: { halign: 'right', cellWidth: 14 },
      3: { cellWidth: 18 },
      4: { cellWidth: 'auto' },
      5: { halign: 'center', fontStyle: 'bold', cellWidth: 28 }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 36) + 5;

  // BAB 4: POPULASI SATWA LIAR & PENDEKATAN SMS
  y = drawCorporateSectionHeading(doc, y, 'BAB 4. POPULASI SATWA LIAR, PERBANDINGAN 3 BULAN & PENDEKATAN SMS');

  // Vector Bar Chart of Monthly Species Population
  const topPop = draft.populasiSatwaLiar.populasiBulanan.slice(0, 10);
  if (topPop.length > 0) {
    y = drawGroupedBarChartVector(doc, y, {
      title: `Distribusi Populasi Satwa Bulan ${info.periodeBulan} ${info.periodeTahun}`,
      subtitle: `Total Populasi Tercatat: ${formatIdNumber(draft.populasiSatwaLiar.totalPopulasiBulanan)} ekor`,
      categories: topPop.map((p) =>
        p.jenisSatwa.length > 10 ? p.jenisSatwa.slice(0, 9) : p.jenisSatwa
      ),
      unitLabel: 'Ekor',
      heightMm: 42,
      series: [
        {
          label: 'Jumlah Individu',
          color: CORP.sky,
          values: topPop.map((p) => p.total)
        }
      ]
    });
  }

  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['Jenis Satwa Liar', 'Total Bulan Berjalan', 'Kategori Risiko']],
    body: [
      ...draft.populasiSatwaLiar.populasiBulanan.map((p) => [
        toAsciiPdfSafe(p.jenisSatwa),
        `${formatIdNumber(p.total)} ekor`,
        p.kategoriRisiko || 'LOW RISK'
      ]),
      ['TOTAL POPULASI BULAN BERJALAN', `${formatIdNumber(draft.populasiSatwaLiar.totalPopulasiBulanan)} ekor`, '-']
    ],
    styles: { fontSize: 7.0, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface },
    columnStyles: {
      0: { fontStyle: 'bold' },
      1: { halign: 'right', fontStyle: 'bold', cellWidth: 38 },
      2: { halign: 'center', cellWidth: 34 }
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.row.index === draft.populasiSatwaLiar.populasiBulanan.length) {
        data.cell.styles.fillColor = [224, 242, 254];
        data.cell.styles.textColor = CORP.navy;
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 32) + 4;

  const sms = draft.populasiSatwaLiar.tigaLangkahStrategisSMS;
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['Analisis & Pendekatan Safety Management System (SMS)', 'Uraian Operasional']],
    body: [
      [
        `Perbandingan 3 Bulan (${toAsciiPdfSafe(draft.populasiSatwaLiar.perbandinganTigaBulanTerakhir.periode)})`,
        toAsciiPdfSafe(draft.populasiSatwaLiar.perbandinganTigaBulanTerakhir.narasi)
      ],
      [toAsciiPdfSafe(sms.identifikasiHazard.judul), toAsciiPdfSafe(sms.identifikasiHazard.deskripsi)],
      [toAsciiPdfSafe(sms.penilaianRisiko.judul), toAsciiPdfSafe(sms.penilaianRisiko.deskripsi)],
      [toAsciiPdfSafe(sms.rencanaPengelolaan.judul), toAsciiPdfSafe(sms.rencanaPengelolaan.deskripsi)]
    ],
    styles: { fontSize: 6.9, cellPadding: 2.0, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: CORP.skyDark, textColor: CORP.white, fontStyle: 'bold' },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: CORP.surface, cellWidth: 52 },
      1: { cellWidth: 'auto' }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 28) + 5;

  // BAB 5: ZONA MAPPING (ZONA 1-6)
  y = drawCorporateSectionHeading(doc, y, 'BAB 5. ZONA MAPPING WILDLIFE HAZARD AREA SISI UDARA (ZONA 1 - 6)');
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['Zona', 'Label Wilayah', 'Cakupan Area Operasional', 'Spesies Teramati']],
    body: draft.zonaMappingWildlife.map((z) => [
      `Zona ${z.zona}`,
      toAsciiPdfSafe(z.label),
      toAsciiPdfSafe(z.deskripsiArea),
      toAsciiPdfSafe(z.spesiesTeramati.join(', ') || '-')
    ]),
    styles: { fontSize: 6.9, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface },
    columnStyles: {
      0: { fontStyle: 'bold', halign: 'center', cellWidth: 16 },
      1: { fontStyle: 'bold', cellWidth: 36 },
      2: { cellWidth: 56 },
      3: { cellWidth: 'auto' }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 36) + 5;

  // BAB 6: LOG INSPEKSI HARIAN & ANALISA
  y = drawCorporateSectionHeading(
    doc,
    y,
    `BAB 6. RINGKASAN LOG INSPEKSI HARIAN (${draft.logWildlifeHazardDaily.daftarLogHarian.length} HARI AKTIF)`
  );
  const dailyRows = draft.logWildlifeHazardDaily.daftarLogHarian.slice(0, 31).map((day) => {
    const totalFindings = day.sesiInspeksi.reduce(
      (sum, ses) => sum + ses.temuanSatwa.reduce((s2, f) => s2 + f.jumlah, 0),
      0
    );
    const sessionsTxt = day.sesiInspeksi.map((s) => s.namaSesi.replace('Inspeksi ', '')).join(', ');
    return [
      toAsciiPdfSafe(day.tanggalFormatted),
      `${day.sesiInspeksi.length} sesi (${toAsciiPdfSafe(sessionsTxt)})`,
      `${formatIdNumber(totalFindings)} ekor`,
      day.sesiInspeksi.every((s) => s.status === 'Closed') ? 'Closed' : 'Open'
    ];
  });

  if (dailyRows.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: TABLE_MARGIN,
      theme: 'grid',
      head: [['Tanggal Inspeksi', 'Cakupan Sesi Patroli', 'Total Temuan Satwa', 'Status']],
      body: dailyRows,
      styles: { fontSize: 6.8, cellPadding: 1.7, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
      headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: CORP.surface },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 42 },
        1: { cellWidth: 'auto' },
        2: { halign: 'right', fontStyle: 'bold', cellWidth: 28 },
        3: { halign: 'center', fontStyle: 'bold', cellWidth: 18 }
      }
    });
    // @ts-expect-error populated by jspdf-autotable
    y = (doc.lastAutoTable?.finalY ?? y + 30) + 4;
  }

  const dAnalisa = draft.logWildlifeHazardDaily.analisaLaporanHarian;
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    body: [
      ['Ringkasan Umum Harian', toAsciiPdfSafe(dAnalisa.ringkasanUmum)],
      ['Pola Pagi & Siang', `${toAsciiPdfSafe(dAnalisa.polaPeriodePagi)} ${toAsciiPdfSafe(dAnalisa.polaPeriodeSiang)}`],
      ['Pola Sore & Malam', `${toAsciiPdfSafe(dAnalisa.polaPeriodeSore)} ${toAsciiPdfSafe(dAnalisa.polaPeriodeMalam)}`],
      ['Efektivitas Inspeksi', toAsciiPdfSafe(dAnalisa.efektivitasInspeksi)]
    ],
    styles: { fontSize: 6.9, cellPadding: 1.9, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: CORP.surface, cellWidth: 40 },
      1: { cellWidth: 'auto' }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 25) + 5;

  // BAB 7 & 8: LETHAL CONTROL
  y = drawCorporateSectionHeading(doc, y, 'BAB 7 & 8. REKAPITULASI TINDAKAN LETHAL CONTROL BULAN BERJALAN');
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['No', 'Jenis Satwa Liar', 'Jumlah (Ekor)', 'Lokasi Tindakan', 'Persentase']],
    body:
      draft.dataLethalBulanBerjalan.rekapitulasiSpesies.length > 0
        ? draft.dataLethalBulanBerjalan.rekapitulasiSpesies.map((item) => [
            String(item.no),
            toAsciiPdfSafe(item.jenisSatwaLiar),
            formatIdNumber(item.jumlahIndividuDilumpuhkan),
            toAsciiPdfSafe(item.lokasiTindakan),
            `${item.persentaseDariTotal.toFixed(1)}%`
          ])
        : [['-', 'Tidak ada tindakan lethal control tercatat pada periode ini', '0', '-', '0.0%']],
    styles: { fontSize: 6.9, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface },
    columnStyles: {
      0: { halign: 'center', cellWidth: 10 },
      1: { fontStyle: 'bold', cellWidth: 46 },
      2: { halign: 'right', fontStyle: 'bold', cellWidth: 24 },
      3: { cellWidth: 'auto' },
      4: { halign: 'right', cellWidth: 20 }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 25) + 5;

  // BAB 9: WILDLIFE STRIKE (WSR)
  y = drawCorporateSectionHeading(
    doc,
    y,
    `BAB 9. LAPORAN INSIDEN WILDLIFE STRIKE PERIODE ${info.periodeBulan.toUpperCase()} ${info.periodeTahun}`,
    CORP.rose
  );
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['No. Laporan', 'Tanggal & Waktu', 'Maskapai / Registrasi', 'Runway / Fase', 'Spesies', 'Damage']],
    body:
      draft.wildlifeStrikePeriodeBerjalan.daftarStrike.length > 0
        ? draft.wildlifeStrikePeriodeBerjalan.daftarStrike.map((s) => [
            toAsciiPdfSafe(s.nomorLaporan),
            `${toAsciiPdfSafe(s.tanggalFormatted)}\n${toAsciiPdfSafe(s.strikeTime)}`,
            `${toAsciiPdfSafe(s.maskapaiDanRegistrasi)} (${toAsciiPdfSafe(s.aircraftType)})`,
            `${toAsciiPdfSafe(s.runwayInUse)} / ${toAsciiPdfSafe(s.strikePhase)}`,
            toAsciiPdfSafe(s.jenisSatwa),
            s.kerusakanPesawat
          ])
        : [['-', 'NIHIL — Tidak terdapat insiden Wildlife Strike tercatat pada bulan ini.', '-', '-', '-', '-']],
    styles: { fontSize: 6.8, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: CORP.rose, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 25) + 4;

  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    body: [[
      `Analisis Tren MoM Wildlife Strike (${toAsciiPdfSafe(draft.wildlifeStrikePeriodeBerjalan.analisisTrenMoM.persentasePerubahan)})`,
      toAsciiPdfSafe(draft.wildlifeStrikePeriodeBerjalan.analisisTrenMoM.narasi)
    ]],
    styles: { fontSize: 6.9, cellPadding: 2.0, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: CORP.surface, cellWidth: 52 }, 1: { cellWidth: 'auto' } }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 18) + 5;

  // BAB 10: OCCURRENCE (WHR)
  y = drawCorporateSectionHeading(doc, y, 'BAB 10. LAPORAN KEJADIAN BAHAYA SATWA LIAR (OCCURRENCE / WHR)', CORP.gold);
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['No. Laporan', 'Tanggal & Waktu', 'Sumber', 'Jenis Hazard & Jumlah', 'Lokasi', 'Tindakan & Hasil']],
    body:
      draft.laporanKejadianBahayaSatwaLiar.daftarOccurrence.length > 0
        ? draft.laporanKejadianBahayaSatwaLiar.daftarOccurrence.map((o) => [
            toAsciiPdfSafe(o.nomorLaporan),
            `${toAsciiPdfSafe(o.tanggalFormatted)}\n${toAsciiPdfSafe(o.waktu)}`,
            toAsciiPdfSafe(o.sumberInformasi),
            `${toAsciiPdfSafe(o.jenisHazard)} (${toAsciiPdfSafe(o.jumlah)})`,
            toAsciiPdfSafe(o.lokasiHazard),
            `${toAsciiPdfSafe(o.tindakan)} -> ${toAsciiPdfSafe(o.hasilTindakan)}`
          ])
        : [['-', 'Tidak terdapat laporan occurrence tercatat pada periode ini.', '-', '-', '-', '-']],
    styles: { fontSize: 6.8, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 25) + 5;

  // BAB 11: PENGELOLAAN HABITAT
  y = drawCorporateSectionHeading(doc, y, 'BAB 11. MONITORING PENGELOLAAN HABITAT AIRSIDE', CORP.emerald);
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['No. Kegiatan', 'Tanggal', 'Lokasi Area Airside', 'Luas Area', 'Deskripsi Kegiatan']],
    body:
      draft.monitoringPengelolaanHabitat.daftarKegiatan.length > 0
        ? draft.monitoringPengelolaanHabitat.daftarKegiatan.map((h) => [
            toAsciiPdfSafe(h.nomorKegiatan),
            toAsciiPdfSafe(h.tanggalFormatted),
            toAsciiPdfSafe(h.lokasi),
            toAsciiPdfSafe(h.luasJumlah),
            toAsciiPdfSafe(h.dokumentasiDeskripsi)
          ])
        : [['-', '-', 'Tidak ada kegiatan pemangkasan/pengelolaan habitat tercatat.', '0 Ha', '-']],
    styles: { fontSize: 6.8, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: CORP.emerald, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 25) + 5;

  // BAB 12: KESIMPULAN TREN & EVALUASI STRATEGIS
  y = drawCorporateSectionHeading(doc, y, 'BAB 12. KESIMPULAN TREN & REKOMENDASI STRATEGIS (5 POIN EKSEKUTIF)');
  const c = draft.kesimpulanTrendBulanBerjalan;
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['Aspek Evaluasi', 'Analisis & Kesimpulan Korporat']],
    body: [
      ['A. Dinamika Populasi & Migrasi', toAsciiPdfSafe(c.poinA_dinamikaPopulasiDanMigrasi)],
      ['B. Dampak Kondisi Cuaca', toAsciiPdfSafe(c.poinB_dampakKondisiCuaca)],
      [
        'C. Efektivitas Mitigasi Operasional',
        `${toAsciiPdfSafe(c.poinC_efektivitasMitigasiOperasional.narasiPembuka)} ${toAsciiPdfSafe(
          c.poinC_efektivitasMitigasiOperasional.evaluasiMoM
        )}`
      ],
      ['D. Optimalisasi SDM & Inventaris', toAsciiPdfSafe(c.poinD_optimalisasiSdmDanInventaris)],
      ['E. Evaluasi Strategis Pimpinan', toAsciiPdfSafe(c.poinE_evaluasiStrategis)]
    ],
    styles: { fontSize: 7.0, cellPadding: 2.1, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold' },
    columnStyles: {
      0: { fontStyle: 'bold', fillColor: CORP.surface, cellWidth: 46 },
      1: { cellWidth: 'auto' }
    }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 40) + 6;

  // LEMBAR PENGESAHAN RESMI
  const sig = draft.lembarPengesahan;
  y = drawCorporateSignOffBlock(doc, y, {
    locationDate: `${toAsciiPdfSafe(sig.tempatPenerbitan)}, ${toAsciiPdfSafe(sig.tanggalPenerbitan)}`,
    leftRole: 'MENGETAHUI / MENYETUJUI',
    leftTitle: toAsciiPdfSafe(sig.pejabatDivisionHead.jabatan),
    leftName: toAsciiPdfSafe(sig.pejabatDivisionHead.nama),
    leftNip: sig.pejabatDivisionHead.nip,
    rightRole: 'DIPERIKSA / DISUSUN OLEH',
    rightTitle: toAsciiPdfSafe(sig.pejabatDepartmentHead.jabatan),
    rightName: toAsciiPdfSafe(sig.pejabatDepartmentHead.nama),
    rightNip: sig.pejabatDepartmentHead.nip
  });

  finalizeCorporatePages(
    doc,
    `LAPORAN BULANAN WHMS - ${info.periodeBulan.toUpperCase()} ${info.periodeTahun}`,
    info.nomorDokumen
  );

  const fileName = buildCorporatePdfFilename(
    'Laporan_Bulanan_WHMS_12_Bab',
    `${info.periodeBulan}_${info.periodeTahun}`
  );
  doc.save(fileName);
  return fileName;
}

// ============================================================================
// 3. LAPORAN REKAPITULASI ARSIP DOKUMEN BULANAN (PDF)
// ============================================================================

export interface ArchiveChartBucket {
  monthIndex: number;
  shortMonth: string;
  totalStrike: number;
  strikeWithDamage: number;
  totalOccurrence: number;
  totalPatroli: number;
  totalSatwa: number;
}

export function exportArchiveStatsCorporatePDF(params: {
  yearFilter: string;
  buckets: ArchiveChartBucket[];
  documents: MonthlyReportDocument[];
}): string {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const yearLabel = params.yearFilter === 'all' ? 'Semua Tahun (2025 - 2027)' : `Tahun ${params.yearFilter}`;
  const docNumber = `WHU-CORP-ARSIP/${params.yearFilter === 'all' ? 'ALL' : params.yearFilter}/CGK`;

  let y = drawCorporateLetterhead(doc, {
    reportTitle: 'REKAPITULASI STATISTIK & DAFTAR ARSIP LAPORAN BULANAN WHU',
    reportSubtitle: 'Konsolidasi Data Bulanan Unit Wildlife Hazard Management - Bandara Internasional Soekarno-Hatta',
    docNumber,
    periodLabel: yearLabel,
    preparedBy: 'Administrator Arsip WHU',
    classification: 'Arsip Korporat Resmi'
  });

  const totals = params.buckets.reduce(
    (acc, b) => {
      acc.strikes += b.totalStrike;
      acc.damage += b.strikeWithDamage;
      acc.occ += b.totalOccurrence;
      acc.patrol += b.totalPatroli;
      acc.satwa += b.totalSatwa;
      return acc;
    },
    { strikes: 0, damage: 0, occ: 0, patrol: 0, satwa: 0 }
  );

  y = drawKpiCardsRow(doc, y, [
    {
      title: 'Total Dokumen Arsip',
      value: formatIdNumber(params.documents.length),
      subtitle: 'Berkas terverifikasi di arsip',
      accent: CORP.navy
    },
    {
      title: 'Akumulasi Strike',
      value: formatIdNumber(totals.strikes),
      subtitle: `${formatIdNumber(totals.damage)} kasus kerusakan`,
      accent: CORP.rose
    },
    {
      title: 'Akumulasi WHR',
      value: formatIdNumber(totals.occ),
      subtitle: 'Occurrence tercatat',
      accent: CORP.gold
    },
    {
      title: 'Populasi & Patroli',
      value: `${formatIdNumber(totals.satwa)} ekor`,
      subtitle: `${formatIdNumber(totals.patrol)} giat patroli`,
      accent: CORP.sky
    }
  ]);

  y = drawCorporateSectionHeading(doc, y, `1. GRAFIK REKAPITULASI BULANAN ARSIP (${yearLabel.toUpperCase()})`);
  y = drawGroupedBarChartVector(doc, y, {
    title: `Grafik Perbandingan Strike & Occurrence Dari Arsip (${yearLabel})`,
    categories: params.buckets.map((b) => b.shortMonth),
    unitLabel: 'Kasus',
    heightMm: 46,
    series: [
      { label: 'Total Strike', color: CORP.sky, values: params.buckets.map((b) => b.totalStrike) },
      { label: 'Ada Kerusakan', color: CORP.rose, values: params.buckets.map((b) => b.strikeWithDamage) },
      { label: 'Occurrence (WHR)', color: CORP.gold, values: params.buckets.map((b) => b.totalOccurrence) }
    ]
  });

  y = drawCorporateSectionHeading(doc, y, `2. DAFTAR BERKAS DOKUMEN ARSIP (${params.documents.length} DOKUMEN)`);
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [['No', 'Judul Dokumen', 'Periode', 'Format', 'Strike / Occ / Satwa', 'Status']],
    body:
      params.documents.length > 0
        ? params.documents.map((d, idx) => [
            String(idx + 1),
            toAsciiPdfSafe(d.title),
            `${toAsciiPdfSafe(d.periodeBulan)} ${d.periodeTahun}`,
            d.fileType.toUpperCase(),
            `${d.totalStrikeBulanIni || 0} / ${d.totalOccurrenceBulanIni || 0} / ${formatIdNumber(d.totalSatwaBulanIni || 0)}`,
            toAsciiPdfSafe(d.statusVerifikasi)
          ])
        : [['-', 'Belum ada dokumen pada filter terpilih.', '-', '-', '-', '-']],
    styles: { fontSize: 6.9, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface },
    columnStyles: {
      0: { halign: 'center', cellWidth: 9 },
      1: { fontStyle: 'bold', cellWidth: 'auto' },
      2: { cellWidth: 28 },
      3: { halign: 'center', cellWidth: 16 },
      4: { halign: 'center', cellWidth: 32 },
      5: { halign: 'center', cellWidth: 24 }
    }
  });

  finalizeCorporatePages(doc, `ARSIP LAPORAN BULANAN WHU (${yearLabel})`, docNumber);
  const fileName = buildCorporatePdfFilename('Rekap_Arsip_Laporan_WHU', params.yearFilter);
  doc.save(fileName);
  return fileName;
}
