/**
 * Corporate PDF Report Engine — PT Angkasa Pura Indonesia (InJourney Airports)
 * Bandar Udara Internasional Soekarno-Hatta (CGK / WIII)
 *
 * Menghasilkan file PDF korporat A4 Portrait beresolusi tinggi dengan grafik vektor,
 * kop surat 3-kolom bebas tabrakan, kotak kontrol dokumen, kartu KPI YTD/Final,
 * tabel terstruktur anti-potong, dan running header/footer (Halaman X dari Y).
 */

import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { getAirsideSafetySealDataUrl, getSoekarnoHattaLogoDataUrl } from './airportAssets';
import { lookupPersonnelNip } from './personnelHelper';
import {
  BASELINE_2025_START_MONTH_INDEX,
  BirdSpeciesStats
} from '../data/wildlifePopulationAnalyticsData';
import type { MultiYearAnalyticsResult } from './wildlifeAnalyticsCalculator';
import type { MonthlyReportDraftJSON } from '../types/monthlyReportDraft';
import type {
  ExecutiveReportConfig,
  ManualMonthlyWSREntry,
  MonthlyReportDocument,
  OccurrenceReport,
  PatrolReport,
  WildlifeStrikeReport
} from '../types';
import {
  buildExecutiveReportDataset,
  ExecutiveIntegrityResult,
  ExecutiveReportDataset
} from './executiveReportEngine';
import { fmtDec, fmtIdCode, fmtInt, fmtPct, fmtYear } from './numberFormat';
import { evaluateStrikeRateCategory, normalizeStrikeRateSettings } from './strikeRateEngine';
import {
  formatCorporateClassification,
  formatOfficialFooter,
  getRuntimeAcuanRegulasi,
  getRuntimeKopNamaDivisi
} from './corporateTextRules';
import { AppLanguage } from '../i18n/types';
import { getRuntimeSpeciesOverrides, translateStatic } from '../i18n/translator';
import { formatZoneDisplayName, getDomainLabel } from '../i18n/domainCodes';
import { formatLocaleDate, formatLocaleTime, formatMonthName } from './i18nFormat';

type RGB = [number, number, number];

const CORP = {
  navy: [0, 43, 102] as RGB,           // #002B66 InJourney / AP2 Deep Navy
  navyDark: [15, 23, 42] as RGB,       // #0F172A Slate 900
  sky: [2, 132, 199] as RGB,           // #0284C7 Sky 600
  skyDark: [3, 105, 161] as RGB,       // #0369A1 Sky 700
  gold: [217, 119, 6] as RGB,          // #D97706 Amber 600
  amberLight: [254, 243, 199] as RGB,  // #FEF3C7 Amber 100
  amberTint: [255, 251, 235] as RGB,   // #FFFBEB Amber 50
  emerald: [5, 150, 105] as RGB,       // #059669 Emerald 600
  emeraldLight: [209, 250, 229] as RGB,// #D1FAE5 Emerald 100
  rose: [225, 29, 72] as RGB,          // #E11D48 Rose 600
  roseLight: [255, 228, 230] as RGB,   // #FFE4E6 Rose 100
  indigo: [79, 70, 229] as RGB,        // #4F46E5 Indigo 600
  slateText: [30, 41, 59] as RGB,      // #1E293B Slate 800
  slateMuted: [100, 116, 139] as RGB,  // #64748B Slate 500
  border: [203, 213, 225] as RGB,      // #CBD5E1 Slate 300
  surface: [248, 250, 252] as RGB,     // #F8FAFC Slate 50
  tintSky: [224, 242, 254] as RGB,     // #E0F2FE Sky 100
  white: [255, 255, 255] as RGB
};

const TABLE_MARGIN = { top: 19, right: 14, bottom: 18, left: 14 };

export class ExecutivePdfIntegrityError extends Error {
  integrity: ExecutiveIntegrityResult;

  constructor(integrity: ExecutiveIntegrityResult) {
    const summary = integrity.errors.map((e) => e.message).join(' | ');
    super(`Validasi integritas laporan eksekutif gagal: ${summary}`);
    this.name = 'ExecutivePdfIntegrityError';
    this.integrity = integrity;
  }
}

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

export function formatIdNumber(
  val: number | null | undefined,
  decimals = 0,
  lang: AppLanguage = 'id'
): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '0';
  return decimals > 0 ? fmtDec(val, decimals, lang) : fmtInt(val, lang);
}

export function formatBaselineCell(
  val: number,
  yearNum: number,
  monthIdx: number,
  options?: { isPreBaselineDash?: boolean; lang?: AppLanguage }
): string {
  const useDash = options?.isPreBaselineDash ?? true;
  if (useDash && yearNum === 2025 && monthIdx < BASELINE_2025_START_MONTH_INDEX && val === 0) {
    return '-';
  }
  return formatIdNumber(val, 0, options?.lang ?? 'id');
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
  const step = max / 4;
  const ticks = [0, step, step * 2, step * 3, max].map((t) =>
    step >= 1 ? Math.round(t) : Number(t.toFixed(1))
  );
  return { max, ticks };
}

function getWibDateTimeString(lang: AppLanguage = 'id', refDate: Date = new Date()): string {
  try {
    const d = formatLocaleDate(refDate, lang, {
      day: '2-digit',
      month: 'long',
      year: 'numeric'
    });
    const t = formatLocaleTime(refDate, lang, true);
    return `${d}, ${t}`;
  } catch {
    return refDate.toISOString().slice(0, 16).replace('T', ' ') + ' WIB';
  }
}

function ensureSpace(doc: jsPDF, y: number, needed: number, topMargin = 19): number {
  const pageHeight = doc.internal.pageSize.getHeight();
  if (y + needed > pageHeight - 18) {
    doc.addPage();
    return topMargin;
  }
  return y;
}

function formatSpeciesTableLabel(
  sp: { id?: string; namaIndonesia: string; namaLatin: string },
  lang: AppLanguage
): string {
  const overrides = getRuntimeSpeciesOverrides();
  if (lang === 'en') {
    const ov = sp.id ? (overrides[sp.id] || '').trim() : '';
    if (ov) {
      return `${toAsciiPdfSafe(ov)}\n(${toAsciiPdfSafe(sp.namaLatin)})`;
    }
    return `${toAsciiPdfSafe(sp.namaLatin)}\n(${toAsciiPdfSafe(sp.namaIndonesia)})`;
  }
  return sp.namaLatin && sp.namaLatin !== '-'
    ? `${toAsciiPdfSafe(sp.namaIndonesia)}\n(${toAsciiPdfSafe(sp.namaLatin)})`
    : toAsciiPdfSafe(sp.namaIndonesia);
}

function formatBirdRiskTier(tier: BirdSpeciesStats['kategoriRisiko'], lang: AppLanguage): string {
  switch (tier) {
    case 'KRITIS':
      return translateStatic(lang, 'corporatePdf.riskCrit');
    case 'TINGGI':
      return translateStatic(lang, 'corporatePdf.riskHigh');
    case 'SEDANG':
      return translateStatic(lang, 'corporatePdf.riskMod');
    default:
      return translateStatic(lang, 'corporatePdf.riskLow');
  }
}

function getRiskChipColors(tierLabel: string): { bg: RGB; fg: RGB } {
  const upper = tierLabel.toUpperCase();
  if (upper.includes('KRITIS') || upper.includes('CRIT')) {
    return { bg: CORP.roseLight, fg: [159, 18, 57] };
  }
  if (upper.includes('TINGGI') || upper.includes('HIGH')) {
    return { bg: CORP.amberLight, fg: [146, 64, 14] };
  }
  if (upper.includes('SEDANG') || upper.includes('MOD')) {
    return { bg: CORP.tintSky, fg: [3, 105, 161] };
  }
  return { bg: CORP.emeraldLight, fg: [6, 95, 70] };
}

/**
 * Menggambar Kop Surat Korporat PT Angkasa Pura Indonesia 3-Kolom Bebas Tabrakan:
 * [Kiri: Logo CGK 14..48mm] | [Tengah: Identitas 50..160mm] | [Kanan: Seal Airside 162..196mm]
 */
function drawCorporateLetterhead(
  doc: jsPDF,
  config: {
    reportTitle: string;
    reportSubtitle: string;
    docNumber: string;
    periodLabel: string;
    standardRef?: string;
    kopNamaDivisi?: string;
    preparedBy?: string;
    printedAtWib?: string;
    classification?: string;
  },
  lang: AppLanguage = 'id'
): number {
  const pageWidth = doc.internal.pageSize.getWidth();

  // Top Corporate Dual Accent Bar (Navy + Gold)
  doc.setFillColor(...CORP.navy);
  doc.rect(0, 0, pageWidth, 2.2, 'F');
  doc.setFillColor(...CORP.gold);
  doc.rect(0, 2.2, pageWidth, 0.8, 'F');

  const topY = 6.2;

  // Column 1 (Left Logo: x = 14..48, maxW = 34mm)
  try {
    const logoUrl = getSoekarnoHattaLogoDataUrl();
    if (logoUrl) {
      doc.addImage(logoUrl, 'PNG', 14, topY + 0.5, 34, 9.6);
    }
  } catch {
    // Non-browser environment fallback
  }

  // Column 3 (Right Seal: x = 182..195, size 12.5x12.5mm)
  try {
    const sealUrl = getAirsideSafetySealDataUrl();
    if (sealUrl) {
      doc.addImage(sealUrl, 'PNG', pageWidth - 26.5, topY - 0.5, 12.5, 12.5);
    }
  } catch {
    // Non-browser environment fallback
  }

  // Column 2 (Center Safe Area: x = 51..159 => width = 108mm, center = 105mm)
  const centerX = pageWidth / 2;
  const centerMaxW = 106;
  let cy = topY + 2.6;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(...CORP.navy);
  const line1 = doc.splitTextToSize('PT ANGKASA PURA INDONESIA (PERSERO)', centerMaxW);
  doc.text(line1[0] || 'PT ANGKASA PURA INDONESIA (PERSERO)', centerX, cy, { align: 'center' });

  cy += 4.3;
  doc.setFontSize(7.8);
  doc.setTextColor(...CORP.slateText);
  const airportSub = toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.headerAirportSub'));
  const line2 = doc.splitTextToSize(airportSub, centerMaxW);
  doc.text(line2[0] || airportSub, centerX, cy, { align: 'center' });

  cy += 3.8;
  doc.setFontSize(7.1);
  doc.setTextColor(...CORP.skyDark);
  const divSub = toAsciiPdfSafe(config.kopNamaDivisi?.trim() || getRuntimeKopNamaDivisi());
  const line3 = doc.splitTextToSize(divSub, centerMaxW);
  doc.text(line3[0] || divSub, centerX, cy, { align: 'center' });

  let y = Math.max(topY + 13.5, cy + 4.0);

  // Corporate Title Banner
  doc.setFillColor(...CORP.navy);
  doc.roundedRect(14, y, pageWidth - 28, 12.2, 1.4, 1.4, 'F');
  doc.setFillColor(...CORP.gold);
  doc.rect(14, y, 2.8, 12.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.2);
  doc.setTextColor(...CORP.white);
  const titleLines = doc.splitTextToSize(toAsciiPdfSafe(config.reportTitle).toUpperCase(), pageWidth - 36);
  doc.text(titleLines[0] || '', 19.5, y + 5.1);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.4);
  doc.setTextColor(226, 232, 240);
  const subLines = doc.splitTextToSize(toAsciiPdfSafe(config.reportSubtitle), pageWidth - 36);
  doc.text(subLines[0] || '', 19.5, y + 9.6);

  y += 14.0;

  // Document Control Metadata Box (4 equal columns, wrapped nicely)
  const boxW = pageWidth - 28;
  const colW = boxW / 4;
  const metaH = 13.0;

  doc.setFillColor(...CORP.surface);
  doc.setDrawColor(...CORP.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(14, y, boxW, metaH, 1, 1, 'FD');

  for (let c = 1; c < 4; c++) {
    doc.line(14 + colW * c, y, 14 + colW * c, y + metaH);
  }

  const metaItems = [
    { label: toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.metaDocNo')), value: toAsciiPdfSafe(config.docNumber) },
    { label: toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.metaPeriod')), value: toAsciiPdfSafe(config.periodLabel) },
    { label: toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.metaStd')), value: toAsciiPdfSafe(config.standardRef || getRuntimeAcuanRegulasi()) },
    {
      label: toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.metaPrinted')),
      value: toAsciiPdfSafe(config.printedAtWib || getWibDateTimeString(lang))
    }
  ];

  metaItems.forEach((item, idx) => {
    const cx = 14 + colW * idx + 2.4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.0);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(item.label, cx, y + 3.8);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(...CORP.navyDark);
    const valLines = doc.splitTextToSize(item.value, colW - 4.8);
    doc.text(valLines.slice(0, 2), cx, y + 7.6);
  });

  y += metaH + 2.2;

  if (config.preparedBy || config.classification) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.8);
    doc.setTextColor(...CORP.slateMuted);
    const leftText = config.preparedBy
      ? toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.preparedByLabel', { name: config.preparedBy }))
      : '';
    const rightText = config.classification
      ? toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.classificationLabel', { cls: config.classification }))
      : toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.classificationDefault'));
    if (leftText) doc.text(leftText, 14, y + 2);
    doc.text(rightText, pageWidth - 14, y + 2, { align: 'right' });
    y += 3.6;
  }

  doc.setDrawColor(...CORP.navy);
  doc.setLineWidth(0.45);
  doc.line(14, y, pageWidth - 14, y);
  return y + 3.5;
}

/**
 * Heading Bab / Bagian Korporat
 */
function drawCorporateSectionHeading(doc: jsPDF, y: number, title: string, accent: RGB = CORP.navy): number {
  const safeY = ensureSpace(doc, y, 14);
  const pageWidth = doc.internal.pageSize.getWidth();
  const width = pageWidth - 28;

  doc.setFillColor(...CORP.surface);
  doc.setDrawColor(...CORP.border);
  doc.setLineWidth(0.25);
  doc.rect(14, safeY, width, 6.2, 'FD');

  doc.setFillColor(...accent);
  doc.rect(14, safeY, 2.6, 6.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.2);
  doc.setTextColor(...CORP.navyDark);
  doc.text(toAsciiPdfSafe(title), 18.8, safeY + 4.3);

  return safeY + 7.8;
}

/**
 * Grid 4 Kartu KPI Eksekutif dengan period badge & formula breakdown
 */
function drawKpiCardsRow(
  doc: jsPDF,
  y: number,
  cards: Array<{ title: string; value: string; subtitle: string; subDetail?: string; accent: RGB }>
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const gap = 3;
  const totalW = pageWidth - 28;
  const cardW = (totalW - gap * (cards.length - 1)) / cards.length;
  const textMaxW = cardW - 5.0;

  const prepared = cards.map((card) => {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    const subLines = doc.splitTextToSize(toAsciiPdfSafe(card.subtitle), textMaxW).slice(0, 2);

    let detailLines: string[] = [];
    if (card.subDetail) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      detailLines = doc.splitTextToSize(toAsciiPdfSafe(card.subDetail), textMaxW).slice(0, 2);
    }

    const subBlockH = subLines.length * 2.6;
    const detailBlockH = detailLines.length * 2.6;
    const neededH = 12.6 + subBlockH + (detailLines.length > 0 ? detailBlockH + 1.2 : 0) + 1.8;
    return { card, subLines, detailLines, neededH };
  });

  const cardH = Math.max(19.5, ...prepared.map((p) => p.neededH));
  const safeY = ensureSpace(doc, y, cardH + 3);

  prepared.forEach(({ card, subLines, detailLines }, idx) => {
    const x = 14 + idx * (cardW + gap);
    doc.setFillColor(...CORP.white);
    doc.setDrawColor(...CORP.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(x, safeY, cardW, cardH, 1.2, 1.2, 'FD');

    doc.setFillColor(...card.accent);
    doc.rect(x, safeY, 1.8, cardH, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    doc.setTextColor(...CORP.slateMuted);
    const tLine = doc.splitTextToSize(toAsciiPdfSafe(card.title).toUpperCase(), cardW - 5)[0] || '';
    doc.text(tLine, x + 3.4, safeY + 4.0);

    const valStr = toAsciiPdfSafe(card.value);
    doc.setFont('helvetica', 'bold');
    let valFontSize = 11.2;
    doc.setFontSize(valFontSize);
    while (valFontSize > 7.2 && doc.getTextWidth(valStr) > textMaxW) {
      valFontSize = Number((valFontSize - 0.4).toFixed(1));
      doc.setFontSize(valFontSize);
    }
    doc.setTextColor(...CORP.navyDark);
    doc.text(valStr, x + 3.4, safeY + 9.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.8);
    doc.setTextColor(...CORP.slateText);
    const subY = safeY + 13.6;
    doc.text(subLines, x + 3.4, subY, { lineHeightFactor: 1.15 });

    if (detailLines.length > 0) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(5.5);
      doc.setTextColor(...CORP.skyDark);
      const detailY = subY + subLines.length * 2.6 + 0.9;
      doc.text(detailLines, x + 3.4, detailY, { lineHeightFactor: 1.15 });
    }
  });

  return safeY + cardH + 4.0;
}

interface VectorBarSeries {
  label: string;
  color: RGB;
  values: number[];
  zeroNote?: string;
  isPartialSeries?: boolean;
}

/**
 * Menggambar batang dengan pola arsir diagonal untuk bulan berjalan (belum final)
 */
function drawHatchedPartialBar(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  color: RGB
): void {
  // Muted fill (blend 38% toward white)
  const r = Math.round(color[0] * 0.48 + 255 * 0.52);
  const g = Math.round(color[1] * 0.48 + 255 * 0.52);
  const b = Math.round(color[2] * 0.48 + 255 * 0.52);
  doc.setFillColor(r, g, b);
  doc.setDrawColor(...color);
  doc.setLineWidth(0.32);
  doc.rect(x, y, w, h, 'FD');

  // Diagonal hatch marks clipped inside bar bounds
  const step = 1.6;
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.28);
  for (let offset = -h; offset < w; offset += step) {
    const x1 = Math.max(x, x + offset);
    const y1 = y + Math.max(0, -offset);
    const x2 = Math.min(x + w, x + offset + h);
    const y2 = y + Math.min(h, w - offset);
    if (x2 > x1 && y2 > y1) {
      doc.line(x1, y2, x2, y1);
    }
  }
}

/**
 * Grafik Batang Vektor Multi-Seri dengan:
 * - Strip Legend terpisah di bawah judul (bebas tabrakan)
 * - Label sumbu Y vertikal 90° di luar tick angka
 * - Label angka pada SEMUA batang > 0 (termasuk nilai 1)
 * - Arsir/opasitas rendah untuk bulan berjalan (Des*) + catatan kaki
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
    preBaselineCount?: number;
    partialMonthIndices?: number[];
    partialFootnote?: string;
    projectionSeries?: { label: string; color: RGB; values: Array<number | null> };
    unitLabel?: string;
    lang?: AppLanguage;
  }
): number {
  const lang: AppLanguage = options.lang ?? 'id';
  const heightMm = options.heightMm ?? 48;
  const hasSubtitle = Boolean(options.subtitle);
  const hasFootnote = Boolean(options.partialFootnote);
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = pageWidth - 28;

  // Pre-layout legend items across 1 or 2 rows so long legends never clip right edge
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  interface LegendChip {
    lbl: string;
    color: RGB;
    isOutline: boolean;
    w: number;
  }
  const chips: LegendChip[] = options.series.map((s) => {
    const sum = s.values.reduce((acc, v) => acc + (Number(v) || 0), 0);
    const rawLbl = sum === 0 && s.zeroNote ? `${s.label} (${s.zeroNote})` : s.label;
    const lbl = toAsciiPdfSafe(rawLbl);
    return { lbl, color: s.color, isOutline: false, w: 3.6 + doc.getTextWidth(lbl) + 5.0 };
  });
  if (options.projectionSeries) {
    const pLbl = toAsciiPdfSafe(options.projectionSeries.label);
    chips.push({
      lbl: pLbl,
      color: options.projectionSeries.color,
      isOutline: true,
      w: 3.6 + doc.getTextWidth(pLbl) + 5.0
    });
  }

  const maxLegendX = pageWidth - 18;
  const legendPlacements: Array<{ chip: LegendChip; x: number; row: number }> = [];
  let curLx = 18;
  let curRow = 0;
  chips.forEach((chip) => {
    if (curLx > 18 && curLx + chip.w - 4 > maxLegendX) {
      curRow += 1;
      curLx = 18;
    }
    legendPlacements.push({ chip, x: curLx, row: curRow });
    curLx += chip.w;
  });
  const legendRowsCount = Math.max(1, curRow + 1);
  const headerH = (hasSubtitle ? 15.2 : 11.8) + (legendRowsCount - 1) * 3.8;
  const footerH = hasFootnote ? 10.5 : 7.0;
  const boxH = heightMm + headerH + footerH;
  const safeY = ensureSpace(doc, y, boxH + 3);

  // Outer card frame
  doc.setFillColor(...CORP.white);
  doc.setDrawColor(...CORP.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(14, safeY, boxW, boxH, 1.2, 1.2, 'FD');

  // Line 1: Chart Title (left-aligned, full width)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(...CORP.navyDark);
  const titleLine = doc.splitTextToSize(toAsciiPdfSafe(options.title), boxW - 8)[0] || '';
  doc.text(titleLine, 18, safeY + 4.8);

  // Line 2 (optional): Subtitle
  if (options.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.4);
    doc.setTextColor(...CORP.slateMuted);
    const subLine = doc.splitTextToSize(toAsciiPdfSafe(options.subtitle), boxW - 8)[0] || '';
    doc.text(subLine, 18, safeY + 8.3);
  }

  // Dedicated Legend Strip below title/subtitle (wrapped cleanly, guaranteed zero overlap)
  const baseLegendY = hasSubtitle ? safeY + 12.1 : safeY + 9.2;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.1);
  legendPlacements.forEach(({ chip, x, row }) => {
    const ly = baseLegendY + row * 3.8;
    if (chip.isOutline) {
      doc.setDrawColor(...chip.color);
      doc.setLineWidth(0.35);
      doc.rect(x, ly - 2.2, 2.6, 2.6, 'S');
      doc.setTextColor(...CORP.slateMuted);
    } else {
      doc.setFillColor(...chip.color);
      doc.roundedRect(x, ly - 2.2, 2.6, 2.6, 0.3, 0.3, 'F');
      doc.setTextColor(...CORP.slateText);
    }
    doc.text(chip.lbl, x + 3.6, ly);
  });

  // Plot area (wider left margin for rotated Y-axis label + tick values)
  const plotLeft = 33.5;
  const plotRight = pageWidth - 18;
  const plotTop = safeY + headerH + 3.2;
  const plotBottom = safeY + boxH - footerH - 1.5;
  const plotW = plotRight - plotLeft;
  const plotH = plotBottom - plotTop;

  const projValues = options.projectionSeries
    ? options.projectionSeries.values.filter((v): v is number => v !== null && v > 0)
    : [];
  const allValues = [...options.series.flatMap((s) => s.values), ...projValues];
  const { max, ticks } = computeNiceChartAxisMax(allValues);

  const catCount = Math.max(1, options.categories.length);
  const groupW = plotW / catCount;

  // Pre-baseline shaded region (e.g., Jan-Jun 2025)
  if (options.preBaselineCount && options.preBaselineCount > 0) {
    const preW = groupW * Math.min(options.preBaselineCount, catCount);
    doc.setFillColor(241, 245, 249);
    doc.rect(plotLeft, plotTop, preW, plotH, 'F');
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.0);
    doc.setTextColor(148, 163, 184);
    doc.text(
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.preBaselineChart')),
      plotLeft + preW / 2,
      plotTop + plotH / 2,
      { align: 'center' }
    );
  }

  // Horizontal gridlines & Y ticks
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.0);
  ticks.forEach((tickVal) => {
    const ratio = tickVal / max;
    const lineY = plotBottom - ratio * plotH;
    doc.setDrawColor(tickVal === 0 ? 100 : 226, tickVal === 0 ? 116 : 232, tickVal === 0 ? 139 : 240);
    doc.setLineWidth(tickVal === 0 ? 0.35 : 0.2);
    doc.line(plotLeft, lineY, plotRight, lineY);

    doc.setTextColor(...CORP.slateMuted);
    doc.text(formatIdNumber(tickVal, 0, lang), plotLeft - 2.0, lineY + 1, { align: 'right' });
  });

  // Left axis spine
  doc.setDrawColor(148, 163, 184);
  doc.setLineWidth(0.3);
  doc.line(plotLeft, plotTop, plotLeft, plotBottom);

  // Rotated 90° Y-axis label clearly outside tick values (at x = 19.2)
  if (options.unitLabel) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...CORP.slateMuted);
    const yLabel = toAsciiPdfSafe(options.unitLabel);
    doc.text(yLabel, 19.2, plotTop + plotH / 2 + doc.getTextWidth(yLabel) / 2, {
      angle: 90
    });
  }

  // Draw grouped bars
  const partialSet = new Set(options.partialMonthIndices || []);
  const seriesCount = Math.max(1, options.series.length);
  const innerPad = groupW * 0.14;
  const usableGroupW = groupW - innerPad * 2;
  const barGap = seriesCount > 1 ? 0.7 : 0;
  const barW = Math.min(8.2, Math.max(1.8, (usableGroupW - barGap * (seriesCount - 1)) / seriesCount));
  const clusterW = barW * seriesCount + barGap * (seriesCount - 1);

  options.categories.forEach((cat, cIdx) => {
    const groupCenterX = plotLeft + cIdx * groupW + groupW / 2;
    const clusterStartX = groupCenterX - clusterW / 2;
    const isPartial = partialSet.has(cIdx);

    options.series.forEach((s, sIdx) => {
      const val = Number(s.values[cIdx] || 0);
      const rawBarH = Math.max(0, (val / max) * plotH);
      const barH = val > 0 ? Math.max(1.1, rawBarH) : 0;
      const bx = clusterStartX + sIdx * (barW + barGap);
      const by = plotBottom - barH;

      // Optional dashed indicative projection outline behind primary bar (sIdx === 0)
      if (options.projectionSeries && sIdx === 0) {
        const projVal = options.projectionSeries.values[cIdx];
        if (projVal !== null && projVal !== undefined && projVal > val) {
          const projH = Math.max(1.4, (projVal / max) * plotH);
          const projY = plotBottom - projH;
          doc.setDrawColor(...options.projectionSeries.color);
          doc.setLineWidth(0.32);
          if (typeof (doc as unknown as { setLineDashPattern?: (p: number[], ph: number) => void }).setLineDashPattern === 'function') {
            (doc as unknown as { setLineDashPattern: (p: number[], ph: number) => void }).setLineDashPattern([1.2, 1.0], 0);
          }
          doc.rect(bx, projY, barW, projH, 'S');
          if (typeof (doc as unknown as { setLineDashPattern?: (p: number[], ph: number) => void }).setLineDashPattern === 'function') {
            (doc as unknown as { setLineDashPattern: (p: number[], ph: number) => void }).setLineDashPattern([], 0);
          }
        }
      }

      if (val > 0) {
        if (isPartial && s.isPartialSeries !== false) {
          drawHatchedPartialBar(doc, bx, by, barW, barH, s.color);
        } else {
          doc.setFillColor(...s.color);
          doc.rect(bx, by, barW, barH, 'F');
        }

        // Render value label on EVERY bar > 0 (including 1!)
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(seriesCount === 1 ? 6.2 : 5.2);
        doc.setTextColor(...CORP.navyDark);
        const lbl =
          seriesCount > 1 && val >= 1000
            ? `${fmtDec(val / 1000, 1, lang)}k`
            : fmtInt(val, lang);
        const labelY = Math.max(plotTop + 1.8, by - 0.9);
        doc.text(lbl, bx + barW / 2, labelY, { align: 'center' });
      }
    });

    // X axis month label (Des* if partial)
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.setTextColor(isPartial ? 180 : CORP.slateText[0], isPartial ? 83 : CORP.slateText[1], isPartial ? 9 : CORP.slateText[2]);
    doc.text(toAsciiPdfSafe(isPartial && !cat.endsWith('*') ? `${cat}*` : cat), groupCenterX, plotBottom + 4.0, {
      align: 'center'
    });
  });

  if (options.partialFootnote) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(5.9);
    doc.setTextColor(146, 64, 14);
    doc.text(toAsciiPdfSafe(options.partialFootnote), 18, safeY + boxH - 2.3);
  }

  return safeY + boxH + 3.8;
}

/**
 * Grafik Batang Horizontal Vektor untuk Top Spesies Burung (label panjang multi-baris, TANPA potong "...")
 */
function drawHorizontalSpeciesChartVector(
  doc: jsPDF,
  y: number,
  speciesList: Array<{
    id?: string;
    namaIndonesia: string;
    namaLatin: string;
    populasi2025: number;
    populasi2026: number;
  }>,
  options: {
    label2025: string;
    label2026: string;
    lang?: AppLanguage;
    yearStr?: string;
    periodBadgeText?: string;
  }
): number {
  const lang: AppLanguage = options.lang ?? 'id';
  const topList = speciesList.slice(0, 10);
  if (topList.length === 0) return y;

  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = pageWidth - 28;
  const labelColW = 62;
  const barStartX = 18 + labelColW;
  const barMaxW = pageWidth - 18 - barStartX - 24;

  // Pre-compute wrapped species names to size rows without ellipsis truncation
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.4);
  const preparedRows = topList.map((sp) => {
    const fullName =
      lang === 'en'
        ? (sp.id ? getRuntimeSpeciesOverrides()[sp.id]?.trim() : '') || `${sp.namaLatin} (${sp.namaIndonesia})`
        : sp.namaIndonesia;
    const lines = doc.splitTextToSize(toAsciiPdfSafe(fullName), labelColW - 3).slice(0, 2);
    const rowH = lines.length > 1 ? 6.8 : 5.1;
    return { sp, lines, rowH };
  });

  const rowsTotalH = preparedRows.reduce((s, r) => s + r.rowH, 0);
  const headerH = 13.5;
  const boxH = headerH + rowsTotalH + 2.5;
  const safeY = ensureSpace(doc, y, boxH + 3);

  doc.setFillColor(...CORP.white);
  doc.setDrawColor(...CORP.border);
  doc.setLineWidth(0.25);
  doc.roundedRect(14, safeY, boxW, boxH, 1.2, 1.2, 'FD');

  // Line 1: Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.0);
  doc.setTextColor(...CORP.navyDark);
  doc.text(
    toAsciiPdfSafe(
      `10 Spesies Teratas Populasi Teramati (2025 Jul-Des vs ${options.yearStr || '2026'} ${options.periodBadgeText || ''})`
    ),
    18,
    safeY + 4.5
  );

  // Line 2: Dedicated Legend strip (no collision)
  const legY = safeY + 8.8;
  doc.setFillColor(...CORP.gold);
  doc.roundedRect(18, legY - 2.2, 2.6, 2.6, 0.3, 0.3, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(...CORP.slateText);
  doc.text(toAsciiPdfSafe(options.label2025), 21.6, legY);

  const leg2X = 21.6 + doc.getTextWidth(toAsciiPdfSafe(options.label2025)) + 7;
  doc.setFillColor(...CORP.sky);
  doc.roundedRect(leg2X, legY - 2.2, 2.6, 2.6, 0.3, 0.3, 'F');
  doc.text(toAsciiPdfSafe(options.label2026), leg2X + 3.6, legY);

  const maxPop = Math.max(1, ...topList.flatMap((s) => [s.populasi2025, s.populasi2026]));

  let ry = safeY + headerH;
  preparedRows.forEach(({ sp, lines, rowH }, idx) => {
    if (idx % 2 === 0) {
      doc.setFillColor(...CORP.surface);
      doc.rect(15.5, ry - 0.8, boxW - 3, rowH, 'F');
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.2);
    doc.setTextColor(...CORP.navyDark);
    const lineStartY = lines.length > 1 ? ry + 1.5 : ry + 2.2;
    doc.text(lines, 18, lineStartY, { lineHeightFactor: 1.1 });

    const w25 = (sp.populasi2025 / maxPop) * barMaxW;
    const w26 = (sp.populasi2026 / maxPop) * barMaxW;
    const barCenterOffset = lines.length > 1 ? 0.3 : -0.1;

    doc.setFillColor(...CORP.gold);
    if (sp.populasi2025 > 0) doc.rect(barStartX, ry + barCenterOffset, Math.max(1.0, w25), 1.8, 'F');

    doc.setFillColor(...CORP.sky);
    if (sp.populasi2026 > 0) doc.rect(barStartX, ry + barCenterOffset + 2.1, Math.max(1.0, w26), 1.8, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.9);
    doc.setTextColor(...CORP.slateText);
    const rightVal = `${fmtInt(sp.populasi2025, lang)} / ${fmtInt(sp.populasi2026, lang)}`;
    doc.text(rightVal, pageWidth - 17, ry + 2.6, { align: 'right' });

    ry += rowH;
  });

  return safeY + boxH + 3.0;
}

/**
 * Blok Tanda Tangan Resmi Korporat (2 Kolom)
 */
const SIGN_OFF_REQUIRED_MM = 36;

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
  const safeY = ensureSpace(doc, y, SIGN_OFF_REQUIRED_MM);
  const pageWidth = doc.internal.pageSize.getWidth();
  const boxW = (pageWidth - 28 - 8) / 2;
  const boxH = 29;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(...CORP.slateText);
  doc.text(toAsciiPdfSafe(config.locationDate), pageWidth - 14, safeY + 2, { align: 'right' });

  const boxY = safeY + 4.0;

  const boxes = [
    {
      x: 14,
      role: config.leftRole,
      title: config.leftTitle,
      name: config.leftName,
      nip: fmtIdCode(config.leftNip || lookupPersonnelNip(config.leftName, 'supervisor')),
      accent: CORP.navy
    },
    {
      x: 14 + boxW + 8,
      role: config.rightRole,
      title: config.rightTitle,
      name: config.rightName,
      nip: fmtIdCode(config.rightNip || lookupPersonnelNip(config.rightName, 'officer')),
      accent: CORP.sky
    }
  ];

  boxes.forEach((b) => {
    doc.setFillColor(...CORP.white);
    doc.setDrawColor(...CORP.border);
    doc.setLineWidth(0.28);
    doc.roundedRect(b.x, boxY, boxW, boxH, 1.2, 1.2, 'FD');

    doc.setFillColor(...CORP.surface);
    doc.roundedRect(b.x, boxY, boxW, 5.8, 1.2, 1.2, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.9);
    doc.setTextColor(...b.accent);
    doc.text(toAsciiPdfSafe(b.role).toUpperCase(), b.x + 3.5, boxY + 4.0);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...CORP.slateText);
    doc.text(toAsciiPdfSafe(b.title), b.x + 3.5, boxY + 9.4);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.1);
    doc.setTextColor(...CORP.navyDark);
    doc.text(`( ${toAsciiPdfSafe(b.name)} )`, b.x + 3.5, boxY + 22.0);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.9);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(`NIP. ${toAsciiPdfSafe(b.nip)}`, b.x + 3.5, boxY + 26.2);
  });

  return boxY + boxH + 2.5;
}

/**
 * Finalisasi Running Header (Hal 2+ bebas tabrakan 2-kolom) dan Running Footer Korporat di SEMUA halaman
 */
export function finalizeCorporatePages(
  doc: jsPDF,
  runningTitle: string,
  docNumber: string,
  lang: AppLanguage = 'id',
  watermarkText?: string,
  acuanRegulasiOverride?: string
): void {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);

    if (watermarkText) {
      doc.saveGraphicsState();
      const gStateCtor = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown }).GState;
      if (gStateCtor && typeof (doc as unknown as { setGState?: (s: unknown) => void }).setGState === 'function') {
        (doc as unknown as { setGState: (s: unknown) => void }).setGState(new gStateCtor({ opacity: 0.16 }));
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(26);
      doc.setTextColor(...CORP.rose);
      doc.text(toAsciiPdfSafe(watermarkText), pageWidth / 2, pageHeight / 2 + 25, {
        align: 'center',
        angle: 42
      });
      doc.restoreGraphicsState();
    }

    if (i > 1) {
      doc.setFillColor(...CORP.navy);
      doc.rect(0, 0, pageWidth, 1.4, 'F');

      // Non-overlapping 2-column running header (Left <= 104mm, Right <= 74mm)
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(6.3);
      doc.setTextColor(...CORP.navy);
      const leftHead = doc.splitTextToSize(
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.runningHeaderAirport')),
        104
      )[0] || '';
      doc.text(leftHead, 14, 9.2);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.3);
      doc.setTextColor(...CORP.slateMuted);
      const rightHeadFull = `${toAsciiPdfSafe(runningTitle)} | ${toAsciiPdfSafe(docNumber)}`;
      const rightHead = doc.splitTextToSize(rightHeadFull, 74)[0] || rightHeadFull;
      doc.text(rightHead, pageWidth - 14, 9.2, { align: 'right' });

      doc.setDrawColor(...CORP.border);
      doc.setLineWidth(0.25);
      doc.line(14, 11.8, pageWidth - 14, 11.8);
    }

    // Running Footer on EVERY page (including Page 1)
    const footerY = pageHeight - 10.5;
    doc.setDrawColor(...CORP.border);
    doc.setLineWidth(0.25);
    doc.line(14, footerY - 2.3, pageWidth - 14, footerY - 2.3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.6);
    doc.setTextColor(...CORP.slateMuted);
    doc.text(
      toAsciiPdfSafe(formatOfficialFooter(lang, acuanRegulasiOverride)),
      14,
      footerY + 1.2
    );

    if (lang === 'en') {
      doc.setFont('helvetica', 'italic');
      doc.setFontSize(5.7);
      doc.setTextColor(...CORP.slateMuted);
      doc.text(
        toAsciiPdfSafe(translateStatic(lang, 'common.freeTextOfficialNote')),
        14,
        footerY + 4.1
      );
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.0);
    doc.setTextColor(...CORP.navy);
    doc.text(
      toAsciiPdfSafe(
        lang === 'en' ? `Page ${i} of ${totalPages}` : `Halaman ${i} dari ${totalPages}`
      ),
      pageWidth - 14,
      footerY + 1.2,
      { align: 'right' }
    );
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
  officerNip?: string;
  metricFocus?: 'strikes' | 'occurrences' | 'patrols' | 'satwa' | 'multi';
  rows?: WildlifeOperationalPdfRow[];
  analytics?: MultiYearAnalyticsResult;
  dataset?: ExecutiveReportDataset;
  patrols?: PatrolReport[];
  occurrences?: OccurrenceReport[];
  strikes?: WildlifeStrikeReport[];
  monthlyDocuments?: MonthlyReportDocument[];
  manualEntries?: Record<number, ManualMonthlyWSREntry>;
  config?: Partial<ExecutiveReportConfig> | null;
  asOfDate?: Date;
  includeMultiYearAndSpecies?: boolean;
  allowDraftWatermark?: boolean;
  lang?: AppLanguage;
}

export interface ExecutivePdfArtifactResult {
  fileName: string;
  bytes: Uint8Array;
  dataset: ExecutiveReportDataset;
  isDraftWatermark: boolean;
}

function buildDatasetFromParams(params: ExportWildlifeOperationalPdfParams): ExecutiveReportDataset {
  if (params.dataset) {
    return params.dataset;
  }
  const yearNum = Number(params.selectedYear) || 2026;
  // Convert legacy `rows` param into manualEntries ONLY if explicit raw inputs weren't passed
  let manualEntries = params.manualEntries;
  if (!manualEntries && params.rows && params.rows.length > 0) {
    const converted: Record<number, ManualMonthlyWSREntry> = {};
    params.rows.forEach((r) => {
      converted[r.monthIndex] = {
        monthIndex: r.monthIndex,
        monthName: r.monthName,
        year: yearNum,
        totalStrike: r.totalStrike,
        strikeWithDamage: r.strikeWithDamage,
        strikeNoDamage: r.strikeNoDamage,
        totalOccurrence: r.totalOccurrence,
        totalPatroli: r.totalPatroli,
        totalSatwa: r.totalSatwa,
        notes: r.notes
      };
    });
    manualEntries = converted;
  }
  if (params.analytics?.executiveDataset && !params.rows && !params.asOfDate && !params.config) {
    return params.analytics.executiveDataset;
  }
  return buildExecutiveReportDataset({
    yearNum,
    asOfDate: params.asOfDate,
    patrols: params.patrols,
    occurrences: params.occurrences,
    strikes: params.strikes,
    monthlyDocuments: params.monthlyDocuments,
    manualEntries,
    config: params.config,
    lang: params.lang || 'id'
  });
}

export function generateWildlifeExecutivePdfArtifact(
  params: ExportWildlifeOperationalPdfParams
): ExecutivePdfArtifactResult {
  const lang: AppLanguage = params.lang ?? 'id';
  const dataset = buildDatasetFromParams(params);
  const {
    yearNum,
    yearStr,
    asOfDate,
    asOfShortCutoff,
    isYearFinal,
    activePartialMonthIndex,
    periodBadgeText,
    ytdFormulaSubtext,
    populationFootnote,
    summaryCards,
    monthlyRows,
    subtotalJanNov,
    totalYtd,
    indicativeDecProjection,
    comparisonRows,
    sec4Subtotals,
    speciesRows,
    speciesTotals,
    spiDefinitionLabel,
    integrity
  } = dataset;

  const isDraftWatermark = !integrity.passed;
  if (isDraftWatermark && !params.allowDraftWatermark) {
    throw new ExecutivePdfIntegrityError(integrity);
  }

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const docNumber = `WHU-CORP-STAT/${yearStr}/CGK-01`;
  const officerDefault = translateStatic(lang, 'corporatePdf.officerDefault');
  const activeOfficerName = params.officerName || officerDefault;
  const isBaseline2025 = yearNum === 2025;
  const pageWidth = doc.internal.pageSize.getWidth();

  // ==========================================================================
  // PAGE 1: KOP + META + BAGIAN 1 (KPI YTD) + BAGIAN 2 (2 GRAFIK TREN)
  // ==========================================================================
  let y = drawCorporateLetterhead(
    doc,
    {
      reportTitle: translateStatic(lang, 'corporatePdf.statReportTitle', { year: yearStr }),
      reportSubtitle: translateStatic(lang, 'corporatePdf.statReportSubtitle'),
      docNumber,
      periodLabel: isBaseline2025 ? 'Baseline Jul-Des 2025 (Final)' : periodBadgeText,
      standardRef: dataset.config.acuanRegulasi || getRuntimeAcuanRegulasi(),
      kopNamaDivisi: dataset.config.kopNamaDivisi || getRuntimeKopNamaDivisi(),
      preparedBy: activeOfficerName,
      printedAtWib: getWibDateTimeString(lang, asOfDate),
      classification: formatCorporateClassification(lang)
    },
    lang
  );

  // Draft Watermark Warning Banner or Current-Month Partial Banner
  if (isDraftWatermark) {
    const boxH = 8.5;
    doc.setFillColor(...CORP.roseLight);
    doc.setDrawColor(...CORP.rose);
    doc.setLineWidth(0.3);
    doc.roundedRect(14, y, pageWidth - 28, boxH, 1, 1, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(159, 18, 57);
    doc.text(
      toAsciiPdfSafe(`DRAFT - DATA BELUM KONSISTEN: ${integrity.errors.map((e) => e.message).join(' | ')}`),
      17,
      y + 5.1,
      { maxWidth: pageWidth - 34 }
    );
    y += boxH + 2.5;
  } else if (isBaseline2025) {
    const noteText = toAsciiPdfSafe(
      'Catatan Baseline: Pencatatan terstruktur WHU dimulai Juli 2025 (Jan-Jun 2025 pra-baseline ditampilkan sebagai "-").'
    );
    doc.setFillColor(...CORP.amberLight);
    doc.setDrawColor(...CORP.gold);
    doc.setLineWidth(0.28);
    doc.roundedRect(14, y, pageWidth - 28, 7.5, 1, 1, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(146, 64, 14);
    doc.text(noteText, 17, y + 4.8);
    y += 9.5;
  } else if (!isYearFinal && activePartialMonthIndex !== null) {
    const partialMonthName = monthlyRows[activePartialMonthIndex]?.monthName || 'Desember';
    doc.setFillColor(...CORP.amberTint);
    doc.setDrawColor(...CORP.gold);
    doc.setLineWidth(0.28);
    doc.roundedRect(14, y, pageWidth - 28, 7.2, 1, 1, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.setTextColor(146, 64, 14);
    doc.text(
      toAsciiPdfSafe(
        `Status Periode: ${periodBadgeText} | Bulan ${partialMonthName} masih berjalan (data 1-${asOfShortCutoff} ${yearStr}, belum final).`
      ),
      17,
      y + 4.7
    );
    y += 9.2;
  }

  // BAGIAN 1: RINGKASAN KPI EKSEKUTIF
  y = drawCorporateSectionHeading(
    doc,
    y,
    `BAGIAN 1: RINGKASAN KINERJA EKSEKUTIF (${periodBadgeText.toUpperCase()})`
  );

  const ekorUnit = translateStatic(lang, 'corporatePdf.unitIndividuals').toLowerCase();
  const rateSettings = dataset.config.strikeRateSettings;
  const effectiveMovCount = summaryCards.strikeRateMovementsDenominator;
  const effectiveStrikeNum = summaryCards.strikeRateStrikesNumerator;
  const movText =
    effectiveMovCount > 0
      ? `${fmtInt(effectiveMovCount, lang)} mov.${dataset.withoutMonthlyBreakdown ? ' (tanpa rincian)' : ''}`
      : 'Belum ada data pergerakan';

  const kpiTag = isBaseline2025 ? '2025' : isYearFinal ? `Final ${yearStr}` : 'YTD';
  const rateTag = dataset.isDecWaitingMovements ? 'Jan-Nov' : kpiTag;
  const normalizedRateSettings = normalizeStrikeRateSettings(rateSettings);
  const ytdEvaluation = evaluateStrikeRateCategory(summaryCards.strikeRateRaw, normalizedRateSettings, lang);
  const strikeDamageCardSub =
    summaryCards.strikeWithDamage === 0 && summaryCards.strikeDamageUnknown > 0
      ? `${fmtInt(summaryCards.strikeConfirmedNoDamage, lang)} tanpa damage, ${fmtInt(summaryCards.strikeDamageUnknown, lang)} blm terkonfirmasi`
      : `Dmg: ${fmtInt(summaryCards.strikeWithDamage, lang)} | NoDmg: ${fmtInt(summaryCards.strikeConfirmedNoDamage, lang)} | Blm Verif: ${fmtInt(summaryCards.strikeDamageUnknown, lang)}`;

  const rateStatusSub = normalizedRateSettings.showInternalTarget
    ? normalizedRateSettings.proposedInternalTargetRatified
      ? `${ytdEvaluation.label} | Target <= ${fmtDec(normalizedRateSettings.proposedInternalTarget, 2, lang)} /10rb`
      : `${ytdEvaluation.label} | Target <= ${fmtDec(normalizedRateSettings.proposedInternalTarget, 2, lang)} (Usulan)`
    : `Status: ${ytdEvaluation.label}`;

  y = drawKpiCardsRow(doc, y, [
    {
      title: `Wildlife Strike (${kpiTag})`,
      value: fmtInt(summaryCards.totalStrike, lang),
      subtitle: strikeDamageCardSub,
      subDetail: ytdFormulaSubtext.strikes,
      accent: CORP.rose
    },
    {
      title: `Strike Rate (${rateTag})`,
      value: `${summaryCards.strikeRateDisplay}${summaryCards.strikeRateRaw !== null ? ' /10rb' : ''}`,
      subtitle: `${fmtInt(effectiveStrikeNum, lang)} strike / ${movText}`,
      subDetail: dataset.isDecWaitingMovements
        ? `${rateStatusSub} | Des: menunggu data pergerakan`
        : rateStatusSub,
      accent: CORP.indigo
    },
    {
      title: `Strike Damage Rate`,
      value: summaryCards.strikeDamageRateDisplay,
      subtitle: `${summaryCards.confirmationCoverageText} | Dmg %: ${totalYtd.damagePercentageShortDisplay}`,
      subDetail: strikeDamageCardSub,
      accent: CORP.gold
    },
    {
      title: `Populasi & WHR (${kpiTag})`,
      value: `${fmtInt(summaryCards.totalPopulasi, lang)} ${ekorUnit}`,
      subtitle: `WHR: ${fmtInt(summaryCards.totalOccurrence, lang)} | Patroli WOR: ${fmtInt(summaryCards.totalPatroli, lang)}`,
      subDetail: ytdFormulaSubtext.birds,
      accent: CORP.sky
    }
  ]);

  // Interpretive caveat, denominator note, configurable threshold status, optional internal target, contextual benchmark & reconciliation
  const caveatLine =
    'Catatan Interpretasi: Strike Rate adalah rasio agregat periode, bukan probabilitas bahwa penerbangan tertentu mengalami strike.';
  const denominatorNote =
    effectiveMovCount > 0
      ? ` Denominator pergerakan: ${fmtInt(effectiveMovCount, lang)} pergerakan${
          dataset.isDecWaitingMovements ? ' (Jan-Nov; Des: menunggu data pergerakan)' : ''
        }.`
      : ' Des: menunggu data pergerakan.';
  const thresholdDocMeta = [
    normalizedRateSettings.evaluationCategories.documentNumber
      ? `Dok: ${normalizedRateSettings.evaluationCategories.documentNumber}`
      : '',
    normalizedRateSettings.evaluationCategories.effectiveDate
      ? `Berlaku: ${normalizedRateSettings.evaluationCategories.effectiveDate}`
      : ''
  ]
    .filter(Boolean)
    .join(', ');
  const thresholdLine = ` Ambang evaluasi: <= ${fmtDec(normalizedRateSettings.evaluationCategories.terkendaliMax ?? 2.6, 2, lang)} Dalam ambang, <= ${fmtDec(normalizedRateSettings.evaluationCategories.warningMax ?? 3.0, 2, lang)} Waspada, > ${fmtDec(normalizedRateSettings.evaluationCategories.warningMax ?? 3.0, 2, lang)} Melampaui batas (${ytdEvaluation.ratificationStatus}${thresholdDocMeta ? ` — ${thresholdDocMeta}` : ''}).`;
  const targetLine = normalizedRateSettings.showInternalTarget
    ? ` Target internal: <= ${fmtDec(normalizedRateSettings.proposedInternalTarget, 2, lang)} per 10.000 pergerakan (${normalizedRateSettings.proposedInternalTargetStatus || 'Usulan, belum disahkan manajemen'}).`
    : '';
  const benchmarkLine = normalizedRateSettings.showCanadaBenchmark
    ? ` Benchmark kontekstual (Kanada), bukan batas ICAO; sumber belum terverifikasi: ${fmtDec(normalizedRateSettings.canadaBenchmarkAvg2010_2014, 1, lang)} (rerata 2010-2014) & ${fmtDec(normalizedRateSettings.canadaBenchmarkRef, 0, lang)} per 10.000 pergerakan.`
    : '';
  const unbackedSplitLine = !dataset.reconciliation.matches
    ? `\nREKONSILIASI SUMBER STRIKE: Strike ber-WSR Final = ${fmtInt(dataset.reconciliation.finalWsrCount, lang)} | Strike input manual (belum ber-WSR) = ${fmtInt(dataset.reconciliation.unbackedCount, lang)}. ${dataset.reconciliation.warningMessage || ''}`
    : '';
  const metaCalloutText = toAsciiPdfSafe(`${caveatLine}${denominatorNote}${thresholdLine}${targetLine}${benchmarkLine}${unbackedSplitLine}`);
  const metaWrapped = doc.splitTextToSize(metaCalloutText, pageWidth - 34);
  const metaBoxH = metaWrapped.length * 2.85 + 3.0;
  doc.setFillColor(...(dataset.reconciliation.matches ? CORP.surface : CORP.amberLight));
  doc.setDrawColor(...(dataset.reconciliation.matches ? CORP.border : CORP.gold));
  doc.setLineWidth(0.22);
  doc.roundedRect(14, y - 1, pageWidth - 28, metaBoxH, 0.8, 0.8, 'FD');
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(5.9);
  doc.setTextColor(...CORP.slateText);
  doc.text(metaWrapped, 16.5, y + 2.3, { lineHeightFactor: 1.18 });
  y += metaBoxH + 2.0;

  // BAGIAN 2: GRAFIK TREN BULANAN
  y = drawCorporateSectionHeading(
    doc,
    y,
    `BAGIAN 2: GRAFIK TREN BULANAN STRIKE, OCCURRENCE & POPULASI (${yearStr})`
  );

  const categories = monthlyRows.map((r) => formatMonthName(r.monthIndex, lang, true));
  const preBaseline = isBaseline2025 ? BASELINE_2025_START_MONTH_INDEX : 0;
  const partialIndices =
    !isYearFinal && activePartialMonthIndex !== null ? [activePartialMonthIndex] : [];
  const partialChartNote =
    partialIndices.length > 0
      ? `*Data berjalan, belum final (s.d. ${asOfShortCutoff} ${yearStr})${indicativeDecProjection.enabled ? ` | ${indicativeDecProjection.note}` : ''}`
      : undefined;

  const damageZeroLabel =
    summaryCards.strikeDamageUnknown > 0
      ? `0 terkonfirmasi (${summaryCards.strikeDamageUnknown} blm terverifikasi)`
      : '0 kejadian (terkonfirmasi)';

  y = drawGroupedBarChartVector(doc, y, {
    title: `Tren Bulanan Wildlife Strike (WSR) & Occurrence (WHR) - ${periodBadgeText}`,
    subtitle: 'Perbandingan total strike, insiden terkonfirmasi kerusakan pesawat, dan deteksi occurrence (WHR).',
    categories,
    preBaselineCount: preBaseline,
    partialMonthIndices: partialIndices,
    partialFootnote: partialChartNote,
    projectionSeries: indicativeDecProjection.enabled
      ? {
          label: 'Proyeksi indikatif, bukan realisasi',
          color: CORP.slateMuted,
          values: monthlyRows.map((_, i) =>
            i === 11 ? indicativeDecProjection.projectedDecStrikes : null
          )
        }
      : undefined,
    unitLabel: 'Kejadian',
    heightMm: 36,
    lang,
    series: [
      {
        label: 'Total Strike',
        color: CORP.sky,
        values: monthlyRows.map((r) => r.totalStrike)
      },
      {
        label: 'Ada Kerusakan (Konf.)',
        color: CORP.rose,
        values: monthlyRows.map((r) => r.strikeWithDamage),
        zeroNote: damageZeroLabel
      },
      {
        label: 'Occurrence (WHR)',
        color: CORP.gold,
        values: monthlyRows.map((r) => r.totalOccurrence)
      }
    ]
  });

  drawGroupedBarChartVector(doc, y, {
    title: `Akumulasi Populasi Satwa Teramati per Bulan - ${periodBadgeText}`,
    subtitle: 'Akumulasi individu satwa liar teramati pada seluruh sesi patroli WHU (bukan individu unik).',
    categories,
    preBaselineCount: preBaseline,
    partialMonthIndices: partialIndices,
    partialFootnote: partialChartNote,
    projectionSeries: indicativeDecProjection.enabled
      ? {
          label: 'Proyeksi indikatif, bukan realisasi',
          color: CORP.slateMuted,
          values: monthlyRows.map((_, i) =>
            i === 11 ? indicativeDecProjection.projectedDecBirds : null
          )
        }
      : undefined,
    unitLabel: 'Ekor',
    heightMm: 36,
    lang,
    series: [
      {
        label: 'Populasi Teramati (Ekor)',
        color: CORP.emerald,
        values: monthlyRows.map((r) => r.totalSatwa)
      }
    ]
  });

  // ==========================================================================
  // PAGE 2: BAGIAN 3 TABEL REKAPITULASI BULANAN & STATUS DATA (UTUH 1 HALAMAN)
  // ==========================================================================
  doc.addPage();
  y = 19;

  y = drawCorporateSectionHeading(
    doc,
    y,
    `BAGIAN 3: TABEL REKAPITULASI BULANAN & STATUS DATA (${yearStr})`
  );

  const decMonthRowIdx = 11;
  const subtotalRowIdx = 12;
  const totalRowIdx = 13;

  const sec3Body = monthlyRows.map((r) => {
    const showDash = r.status === 'BELUM_DIMULAI' || (r.isCurrentPartial && !r.hasOperationalData);
    const cellFmt = (v: number) => (showDash ? '-' : fmtInt(v, lang));
    return [
      toAsciiPdfSafe(r.monthName),
      toAsciiPdfSafe(r.statusBadgeLabel),
      cellFmt(r.totalStrike),
      cellFmt(r.strikeWithDamage),
      cellFmt(r.strikeConfirmedNoDamage),
      cellFmt(r.strikeDamageUnknown),
      cellFmt(r.totalOccurrence),
      cellFmt(r.totalPatroli),
      cellFmt(r.totalSatwa),
      r.aircraftMovements > 0 ? fmtInt(r.aircraftMovements, lang) : '—',
      toAsciiPdfSafe(r.strikeRateDisplay),
      toAsciiPdfSafe(r.strikeDamageRateShortDisplay),
      toAsciiPdfSafe(r.notes)
    ];
  });

  // Row 12: SUBTOTAL JAN-NOV (FINAL)
  sec3Body.push([
    'SUBTOTAL JAN-NOV (FINAL)',
    'Final (11 Bln)',
    fmtInt(subtotalJanNov.strikes, lang),
    fmtInt(subtotalJanNov.damage, lang),
    fmtInt(subtotalJanNov.confirmedNoDamage, lang),
    fmtInt(subtotalJanNov.damageUnknown, lang),
    fmtInt(subtotalJanNov.occurrences, lang),
    fmtInt(subtotalJanNov.patrols, lang),
    fmtInt(subtotalJanNov.birds, lang),
    subtotalJanNov.movements > 0 ? fmtInt(subtotalJanNov.movements, lang) : '—',
    toAsciiPdfSafe(subtotalJanNov.strikeRateDisplay),
    toAsciiPdfSafe(subtotalJanNov.strikeDamageRateShortDisplay),
    'Akumulasi resmi Januari-November (terkunci final)'
  ]);

  // Row 13: TOTAL YTD s.d. <tanggal> (termasuk Des berjalan) OR TOTAL TAHUN <year> (FINAL)
  const ytdTotalLabel = isYearFinal
    ? `TOTAL TAHUN ${yearStr} (FINAL)`
    : `TOTAL YTD s.d. ${asOfShortCutoff} (termasuk Des berjalan)`;
  const ytdNoteLabel = isYearFinal
    ? `Konsolidasi penuh 12 bulan tahun ${yearStr} (Final)${dataset.withoutMonthlyBreakdown ? ' | tanpa rincian bulan' : ''}`
    : `Termasuk Desember berjalan (1-${asOfShortCutoff} ${yearStr})${
        dataset.isDecWaitingMovements ? '; Rate hitung Jan-Nov (Des: menunggu data pergerakan)' : ''
      }${dataset.withoutMonthlyBreakdown ? ' | tanpa rincian bulan' : ''}`;
  const ytdRateCell = dataset.isDecWaitingMovements
    ? subtotalJanNov.strikeRateDisplay
    : totalYtd.strikeRateDisplay;
  const ytdDmgRateCell = dataset.isDecWaitingMovements
    ? subtotalJanNov.strikeDamageRateShortDisplay
    : totalYtd.strikeDamageRateShortDisplay;

  sec3Body.push([
    toAsciiPdfSafe(ytdTotalLabel),
    isYearFinal ? 'Final' : 'YTD Berjalan',
    fmtInt(totalYtd.strikes, lang),
    fmtInt(totalYtd.damage, lang),
    fmtInt(totalYtd.confirmedNoDamage, lang),
    fmtInt(totalYtd.damageUnknown, lang),
    fmtInt(totalYtd.occurrences, lang),
    fmtInt(totalYtd.patrols, lang),
    fmtInt(totalYtd.birds, lang),
    totalYtd.movements > 0 ? fmtInt(totalYtd.movements, lang) : '—',
    toAsciiPdfSafe(ytdRateCell),
    toAsciiPdfSafe(ytdDmgRateCell),
    toAsciiPdfSafe(ytdNoteLabel)
  ]);

  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      'Bulan',
      'Status Data',
      'Total\nStrike',
      'Ada\nDmg',
      'No Dmg\n(Konf.)',
      'Blm\nVerif',
      'WHR\n(Occ)',
      'Patroli\nWOR',
      'Populasi\n(Ekor)',
      'Pergerakan\nPesawat',
      'Strike Rate\n/10rb Mov',
      'Dmg Rate\n/10rb Mov',
      'Keterangan'
    ]],
    body: sec3Body,
    styles: {
      fontSize: 6.0,
      cellPadding: 1.55,
      textColor: CORP.slateText,
      lineColor: CORP.border,
      lineWidth: 0.2,
      valign: 'middle',
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: CORP.navy,
      textColor: CORP.white,
      fontStyle: 'bold',
      fontSize: 5.8,
      halign: 'center'
    },
    alternateRowStyles: { fillColor: CORP.surface },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 22.0 },
      1: { halign: 'center', cellWidth: 15.5 },
      2: { halign: 'right', fontStyle: 'bold', cellWidth: 9.0 },
      3: { halign: 'right', cellWidth: 8.5 },
      4: { halign: 'right', cellWidth: 9.5 },
      5: { halign: 'right', cellWidth: 9.0 },
      6: { halign: 'right', cellWidth: 9.0 },
      7: { halign: 'right', cellWidth: 9.5 },
      8: { halign: 'right', fontStyle: 'bold', cellWidth: 12.5 },
      9: { halign: 'right', cellWidth: 14.0 },
      10: { halign: 'right', cellWidth: 13.5 },
      11: { halign: 'right', cellWidth: 14.0 },
      12: { cellWidth: 'auto' }
    },
    didParseCell: (data) => {
      if (data.section !== 'body') return;
      const rIdx = data.row.index;
      if (rIdx === decMonthRowIdx && !isYearFinal) {
        data.cell.styles.fillColor = CORP.amberLight;
        data.cell.styles.textColor = [120, 53, 15];
        if (data.column.index === 1) {
          data.cell.styles.fontStyle = 'bold';
        }
      } else if (rIdx === subtotalRowIdx) {
        data.cell.styles.fillColor = [241, 245, 249];
        data.cell.styles.textColor = CORP.navyDark;
        data.cell.styles.fontStyle = 'bold';
      } else if (rIdx === totalRowIdx) {
        data.cell.styles.fillColor = CORP.tintSky;
        data.cell.styles.textColor = CORP.navy;
        data.cell.styles.fontStyle = 'bold';
      }
    }
  });

  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 95) + 4;

  // Footnote definisi Populasi, Damage Coverage, Strike Rate & Rekonsiliasi WSR Final vs Manual
  const sec3ReconSplitText = !dataset.reconciliation.matches
    ? ` Rekonsiliasi sumber strike: Strike ber-WSR Final = ${fmtInt(dataset.reconciliation.finalWsrCount, lang)} | Strike input manual (belum ber-WSR) = ${fmtInt(dataset.reconciliation.unbackedCount, lang)}${
        dataset.reconciliation.unbackedMonths.length > 0
          ? ` (${dataset.reconciliation.unbackedMonths.map((m) => `${m.monthName}: ${fmtInt(m.unbackedCount, lang)}`).join(', ')})`
          : ''
      }.`
    : ' Rekonsiliasi sumber strike: 100% sinkron dengan catatan WSR berstatus Final.';
  doc.setFont('helvetica', 'italic');
  doc.setFontSize(6.3);
  doc.setTextColor(...CORP.slateMuted);
  const footLines3 = doc.splitTextToSize(
    toAsciiPdfSafe(
      `Catatan: ${populationFootnote} Cakupan konfirmasi kerusakan YTD: ${totalYtd.confirmationCoverageText} (Damage Unknown tidak pernah dihitung sebagai No Damage). Strike Damage Rate: ${totalYtd.strikeDamageRateDisplay}; Damage Percentage: ${totalYtd.damagePercentageDisplay}. Sumber pergerakan: ${totalYtd.movementSource}. Pergerakan = 0 atau belum diisi ditampilkan "—".${sec3ReconSplitText}`
    ),
    pageWidth - 28
  );
  doc.text(footLines3, 14, y);
  y += footLines3.length * 3.2 + 3.5;

  // ==========================================================================
  // PAGE 3: BAGIAN 4 KOMPARASI MULTI-TAHUN (2025 vs 2026 vs TARGET SPI 2027)
  // ==========================================================================
  if (params.includeMultiYearAndSpecies !== false) {
    doc.addPage();
    y = 19;

    y = drawCorporateSectionHeading(
      doc,
      y,
      `BAGIAN 4: KOMPARASI MULTI-TAHUN (2025 vs ${yearStr} vs TARGET SPI 2027)`
    );

    // Explicit Baseline Coverage & SPI Definition Callout Box
    const spiBoxText = toAsciiPdfSafe(
      `Cakupan Baseline 2025: Data resmi 2025 hanya mencakup Juli-Desember 2025 (Jan-Jun merupakan pra-pencatatan). Komparasi setara membandingkan periode Jul-Nov 2025 vs Jul-Nov ${yearStr}, sedangkan Desember ${yearStr} dipisahkan sebagai periode ${isYearFinal ? 'Final' : `berjalan s.d. ${asOfShortCutoff}`}.\n${spiDefinitionLabel}`
    );
    const spiWrapped = doc.splitTextToSize(spiBoxText, pageWidth - 34);
    const spiBoxH = spiWrapped.length * 3.3 + 4.2;
    doc.setFillColor(...CORP.surface);
    doc.setDrawColor(...CORP.border);
    doc.setLineWidth(0.25);
    doc.roundedRect(14, y, pageWidth - 28, spiBoxH, 1, 1, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(...CORP.slateText);
    doc.text(spiWrapped, 17, y + 4.0, { lineHeightFactor: 1.25 });
    y += spiBoxH + 3.5;

    const rate25Str = sec4Subtotals.total2025JulDec.strikeRateDisplay;
    const rate26Period = dataset.isDecWaitingMovements ? dataset.subtotalJanNov : sec4Subtotals.total2026Ytd;
    const rate26Str = rate26Period.strikeRateDisplay;
    const rate26Label = dataset.isDecWaitingMovements ? `${yearStr} (Jan-Nov)` : yearStr;
    const dmgRate26Str = rate26Period.strikeDamageRateShortDisplay;
    const rate27Str = fmtDec(sec4Subtotals.targets2027.strikeRateTarget, 2, lang);

    y = drawGroupedBarChartVector(doc, y, {
      title: `Perbandingan Kejadian Strike Bulanan: 2025 (Jul-Des) vs ${yearStr} (${periodBadgeText})`,
      subtitle: `Strike Rate: 2025 = ${rate25Str} | ${rate26Label} = ${rate26Str} (Damage Rate: ${dmgRate26Str}) | Target SPI 2027 = ${rate27Str} / 10rb pergerakan.`,
      categories: comparisonRows.map((m) => formatMonthName(m.monthIndex, lang, true)),
      preBaselineCount: BASELINE_2025_START_MONTH_INDEX,
      partialMonthIndices: partialIndices,
      partialFootnote: partialChartNote,
      unitLabel: 'Strike',
      heightMm: 40,
      lang,
      series: [
        {
          label: '2025 (Jul-Des Final)',
          color: CORP.gold,
          values: comparisonRows.map((m) => m.strikes2025 ?? 0),
          isPartialSeries: false
        },
        {
          label: `${yearStr} (${periodBadgeText})`,
          color: CORP.sky,
          values: comparisonRows.map((m) => m.strikes2026),
          isPartialSeries: true
        }
      ]
    });

    const t27 = sec4Subtotals.targets2027;
    const formatCompMonthRow = (m: typeof comparisonRows[number], labelOverride?: string) => {
      const showDash26 = m.status2026 === 'BELUM_DIMULAI' || (m.isDec2026Partial && !m.hasOperationalData2026);
      return [
        toAsciiPdfSafe(labelOverride || m.monthName),
        m.isPreBaseline2025 ? '-' : fmtInt(m.strikes2025 ?? 0, lang),
        m.isPreBaseline2025 ? '-' : fmtInt(m.occurrences2025 ?? 0, lang),
        m.isPreBaseline2025 ? '-' : fmtInt(m.birds2025 ?? 0, lang),
        showDash26 ? '-' : fmtInt(m.strikes2026, lang),
        showDash26 ? '-' : fmtInt(m.occurrences2026, lang),
        showDash26 ? '-' : fmtInt(m.birds2026, lang),
        m.deltaStrikes26vs25 !== null ? (m.deltaStrikes26vs25 > 0 ? `+${m.deltaStrikes26vs25}` : String(m.deltaStrikes26vs25)) : '-',
        m.pctBirds26vs25 !== null ? fmtPct(m.pctBirds26vs25, 1, true, lang) : '-'
      ];
    };

    const compBody: string[][] = [];
    const janNovComp = comparisonRows.slice(0, 11);
    const decComp = comparisonRows[11];

    janNovComp.forEach((m) => compBody.push(formatCompMonthRow(m)));

    const subtotalRowSec4 = [
      'SUBTOTAL JUL-NOV (Setara)',
      fmtInt(sec4Subtotals.julNov2025.strikes, lang),
      fmtInt(sec4Subtotals.julNov2025.occurrences, lang),
      fmtInt(sec4Subtotals.julNov2025.birds, lang),
      fmtInt(sec4Subtotals.julNov2026.strikes, lang),
      fmtInt(sec4Subtotals.julNov2026.occurrences, lang),
      fmtInt(sec4Subtotals.julNov2026.birds, lang),
      sec4Subtotals.deltaJulNovStrikes > 0
        ? `+${sec4Subtotals.deltaJulNovStrikes}`
        : String(sec4Subtotals.deltaJulNovStrikes),
      sec4Subtotals.pctJulNovBirds !== null
        ? fmtPct(sec4Subtotals.pctJulNovBirds, 1, true, lang)
        : '-'
    ];

    let decPartialRowIdx = -1;
    let subJulNovIdx = -1;

    if (!isYearFinal) {
      // Partial Dec 2026 isolated AFTER comparable Jul-Nov subtotal (never directly compared with full Dec 2025)
      subJulNovIdx = compBody.length;
      compBody.push(subtotalRowSec4);

      decPartialRowIdx = compBody.length;
      compBody.push(
        formatCompMonthRow(
          decComp,
          `Desember (Terpisah: ${yearStr} Berjalan s.d. ${asOfShortCutoff})`
        )
      );
    } else {
      compBody.push(formatCompMonthRow(decComp));
      subJulNovIdx = compBody.length;
      compBody.push(subtotalRowSec4);
    }

    const total25Vs26Idx = compBody.length;
    compBody.push([
      `TOTAL (2025 Jul-Des | ${yearStr} ${isYearFinal ? 'Final' : 'YTD'})`,
      fmtInt(sec4Subtotals.total2025JulDec.strikes, lang),
      fmtInt(sec4Subtotals.total2025JulDec.occurrences, lang),
      fmtInt(sec4Subtotals.total2025JulDec.birds, lang),
      fmtInt(sec4Subtotals.total2026Ytd.strikes, lang),
      fmtInt(sec4Subtotals.total2026Ytd.occurrences, lang),
      fmtInt(sec4Subtotals.total2026Ytd.birds, lang),
      '-',
      '-'
    ]);

    const target27Idx = compBody.length;
    compBody.push([
      'TARGET 2027 (SPI Tahunan)',
      '-',
      '-',
      '-',
      fmtInt(t27.strikesTarget, lang),
      fmtInt(t27.occurrencesTarget, lang),
      fmtInt(t27.populationTarget, lang),
      `Rate <= ${fmtDec(t27.strikeRateTarget, 2, lang)}`,
      `Dmg: ${fmtInt(t27.damageTarget, lang)}`
    ]);

    autoTable(doc, {
      startY: y,
      margin: TABLE_MARGIN,
      theme: 'grid',
      head: [[
        'Bulan / Periode',
        '2025\nStrike',
        '2025\nWHR',
        '2025\nPopulasi',
        `${yearStr}\nStrike`,
        `${yearStr}\nWHR`,
        `${yearStr}\nPopulasi`,
        'Delta\nStrike',
        'Delta %\nPopulasi'
      ]],
      body: compBody,
      styles: {
        fontSize: 6.4,
        cellPadding: 1.45,
        textColor: CORP.slateText,
        lineColor: CORP.border,
        lineWidth: 0.2,
        valign: 'middle'
      },
      headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold', halign: 'center', fontSize: 6.4 },
      alternateRowStyles: { fillColor: CORP.surface },
      columnStyles: {
        0: { fontStyle: 'bold', cellWidth: 48 },
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right', fontStyle: 'bold' },
        5: { halign: 'right' },
        6: { halign: 'right', fontStyle: 'bold' },
        7: { halign: 'right' },
        8: { halign: 'right' }
      },
      didParseCell: (data) => {
        if (data.section !== 'body') return;
        const rIdx = data.row.index;
        if (rIdx === decPartialRowIdx) {
          data.cell.styles.fillColor = CORP.amberLight;
          data.cell.styles.textColor = [120, 53, 15];
        } else if (rIdx === subJulNovIdx) {
          data.cell.styles.fillColor = [241, 245, 249];
          data.cell.styles.textColor = CORP.navyDark;
          data.cell.styles.fontStyle = 'bold';
        } else if (rIdx === total25Vs26Idx) {
          data.cell.styles.fillColor = CORP.tintSky;
          data.cell.styles.textColor = CORP.navy;
          data.cell.styles.fontStyle = 'bold';
        } else if (rIdx === target27Idx) {
          data.cell.styles.fillColor = CORP.emeraldLight;
          data.cell.styles.textColor = [6, 95, 70];
          data.cell.styles.fontStyle = 'bold';
        }
      }
    });

    // @ts-expect-error populated by jspdf-autotable
    y = (doc.lastAutoTable?.finalY ?? y + 60) + 3.2;

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.3);
    doc.setTextColor(...CORP.slateMuted);
    const sec4Note = doc.splitTextToSize(
      toAsciiPdfSafe(
        `Sumber Target SPI 2027: ${t27.documentSource}. ${populationFootnote}`
      ),
      pageWidth - 28
    );
    doc.text(sec4Note, 14, y);

    // ========================================================================
    // PAGE 4: BAGIAN 5 PROFIL SPESIES BURUNG + PENGESAHAN (ANTI-ORPHAN)
    // ========================================================================
    doc.addPage();
    y = 19;

    y = drawCorporateSectionHeading(
      doc,
      y,
      `BAGIAN 5: PROFIL POPULASI SPESIES BURUNG & MATRIKS RISIKO (${yearStr})`
    );

    const chartSpecies = speciesRows.filter((s) => !s.isUnidentifiedBucket).slice(0, 10);
    if (chartSpecies.length > 0) {
      y = drawHorizontalSpeciesChartVector(doc, y, chartSpecies, {
        label2025: 'Populasi 2025 (Jul-Des)',
        label2026: `Populasi ${yearStr} (${periodBadgeText})`,
        lang,
        yearStr,
        periodBadgeText
      });
    }

    const colPop25Hdr = 'Pop. 2025\n(Jul-Des)';
    const colPop26Hdr = isYearFinal
      ? `Pop. ${yearStr}\n(Final)`
      : `Pop. ${yearStr}\n(YTD s.d. ${asOfShortCutoff})`;

    const speciesHead = [[
      'Spesies Burung',
      'Risiko',
      colPop25Hdr,
      colPop26Hdr,
      "Strike\n'25",
      "Strike\n'26",
      'Keterangan & Mitigasi'
    ]];

    const mapSpeciesRow = (sp: typeof speciesRows[number]) => [
      formatSpeciesTableLabel(sp, lang),
      toAsciiPdfSafe(formatBirdRiskTier(sp.kategoriRisiko, lang)),
      fmtInt(sp.populasi2025, lang),
      fmtInt(sp.populasi2026, lang),
      fmtInt(sp.strikes2025, lang),
      fmtInt(sp.strikes2026, lang),
      toAsciiPdfSafe(sp.deskripsiMitigasi)
    ];

    const totalSpeciesRow = [
      'TOTAL KESELURUHAN',
      '-',
      fmtInt(speciesTotals.populasi2025, lang),
      fmtInt(speciesTotals.populasi2026, lang),
      fmtInt(speciesTotals.strikes2025, lang),
      fmtInt(speciesTotals.strikes2026, lang),
      `Konsisten 100% dengan Bagian 3 (${periodBadgeText})`
    ];

    const renderSpeciesAutoTable = (rowsToRender: string[][], includeTotalRow: boolean, startY: number) => {
      const finalBody = includeTotalRow ? [...rowsToRender, totalSpeciesRow] : rowsToRender;
      autoTable(doc, {
        startY,
        margin: TABLE_MARGIN,
        theme: 'grid',
        rowPageBreak: 'avoid',
        head: speciesHead,
        body: finalBody,
        styles: {
          fontSize: 6.25,
          cellPadding: 1.15,
          textColor: CORP.slateText,
          lineColor: CORP.border,
          lineWidth: 0.2,
          overflow: 'linebreak',
          valign: 'middle'
        },
        headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold', fontSize: 6.3, halign: 'center' },
        alternateRowStyles: { fillColor: CORP.surface },
        columnStyles: {
          0: { fontStyle: 'bold', cellWidth: 42 },
          1: { halign: 'center', fontStyle: 'bold', cellWidth: 16 },
          2: { halign: 'right', cellWidth: 17 },
          3: { halign: 'right', fontStyle: 'bold', cellWidth: 19 },
          4: { halign: 'right', cellWidth: 12 },
          5: { halign: 'right', fontStyle: 'bold', cellWidth: 12 },
          6: { cellWidth: 'auto' }
        },
        didParseCell: (data) => {
          if (data.section !== 'body') return;
          if (includeTotalRow && data.row.index === finalBody.length - 1) {
            data.cell.styles.fillColor = CORP.tintSky;
            data.cell.styles.textColor = CORP.navy;
            data.cell.styles.fontStyle = 'bold';
            return;
          }
          if (data.column.index === 1) {
            const chip = getRiskChipColors(String(data.cell.raw || ''));
            data.cell.styles.fillColor = chip.bg;
            data.cell.styles.textColor = chip.fg;
            data.cell.styles.fontStyle = 'bold';
          }
        }
      });
      // @ts-expect-error populated by jspdf-autotable
      return (doc.lastAutoTable?.finalY ?? startY + 30) + 2.8;
    };

    const allMappedSpecies = speciesRows.map(mapSpeciesRow);
    const pageH = doc.internal.pageSize.getHeight();
    // Compute accurate wrapped table height estimate so Sign-Off + TOTAL never orphan onto next page
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.25);
    const estRowHeights = [...allMappedSpecies, totalSpeciesRow].map((row) => {
      const col0Lines = doc.splitTextToSize(row[0] || '', 39.5).length;
      const col6Lines = doc.splitTextToSize(row[6] || '', 61).length;
      const maxLines = Math.max(col0Lines, col6Lines, 1);
      return maxLines * 2.6 + 2.4;
    });
    const approxTableH = 9.0 + estRowHeights.reduce((s, h) => s + h, 0);
    const neededTailMm = 7 + SIGN_OFF_REQUIRED_MM;

    if (allMappedSpecies.length > 3 && y + approxTableH + neededTailMm > pageH - 18) {
      // Split cleanly so at least the last 3 species rows + TOTAL stay coupled with Sign-Off
      const tailCount = Math.min(3, allMappedSpecies.length);
      const headChunk = allMappedSpecies.slice(0, allMappedSpecies.length - tailCount);
      const tailChunk = allMappedSpecies.slice(allMappedSpecies.length - tailCount);
      y = renderSpeciesAutoTable(headChunk, false, y);
      y = ensureSpace(doc, y, tailCount * 9.5 + 14 + neededTailMm);
      y = renderSpeciesAutoTable(tailChunk, true, y);
    } else {
      y = renderSpeciesAutoTable(allMappedSpecies, true, y);
    }

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(6.3);
    doc.setTextColor(...CORP.slateMuted);
    const popFootLines = doc.splitTextToSize(toAsciiPdfSafe(populationFootnote), pageWidth - 28);
    doc.text(popFootLines, 14, y);
    y += popFootLines.length * 3.2 + 3.5;
  }

  // Corporate Sign-Off Block (Guaranteed never orphaned alone on a page)
  const signDate = formatLocaleDate(asOfDate, lang, {
    day: '2-digit',
    month: 'long',
    year: 'numeric'
  });
  drawCorporateSignOffBlock(doc, y, {
    locationDate: translateStatic(lang, 'corporatePdf.locationDatePrefix', { date: signDate }),
    leftRole: translateStatic(lang, 'corporatePdf.signVerifiedRole'),
    leftTitle: translateStatic(lang, 'corporatePdf.signVerifiedTitle'),
    leftName: 'RACHMADITYA',
    leftNip: '20242233',
    rightRole: translateStatic(lang, 'corporatePdf.signPreparedRole'),
    rightTitle: translateStatic(lang, 'corporatePdf.signPreparedTitle'),
    rightName: activeOfficerName,
    rightNip: params.officerNip
  });

  finalizeCorporatePages(
    doc,
    `Statistik Operasional WHU ${yearStr}`,
    docNumber,
    lang,
    isDraftWatermark ? 'DRAFT - DATA BELUM KONSISTEN' : undefined,
    dataset.config.acuanRegulasi
  );

  const fileName = buildCorporatePdfFilename(
    isDraftWatermark ? 'DRAFT_Laporan_Eksekutif_WHU_CGK' : 'Laporan_Eksekutif_WHU_CGK',
    yearStr
  );
  const arrayBuffer = doc.output('arraybuffer');
  const bytes = new Uint8Array(arrayBuffer);

  // Trigger browser download when running inside DOM
  if (typeof document !== 'undefined' && typeof doc.save === 'function') {
    try {
      doc.save(fileName);
    } catch {
      // Ignore save failures in headless test contexts
    }
  }

  return {
    fileName,
    bytes,
    dataset,
    isDraftWatermark
  };
}

export function exportWildlifeOperationalCorporatePDF(params: ExportWildlifeOperationalPdfParams): string {
  return generateWildlifeExecutivePdfArtifact(params).fileName;
}

// ============================================================================
// 2. LAPORAN BULANAN RESMI WHMS LENGKAP — 12 BAB (DARI MONTHLY DRAFT MODAL)
// ============================================================================

export function buildMonthlyDraftCorporatePdfDocument(
  draft: MonthlyReportDraftJSON,
  lang: AppLanguage = 'id'
): { doc: jsPDF; fileName: string } {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const info = draft.documentInfo;
  const localizedMonth = formatMonthName(info.periodeBulan, lang) || info.periodeBulan;

  let y = drawCorporateLetterhead(
    doc,
    {
      reportTitle: lang === 'en'
        ? translateStatic(lang, 'corporatePdf.monthlyDefaultTitle')
        : info.judul || translateStatic(lang, 'corporatePdf.monthlyDefaultTitle'),
      reportSubtitle: `${info.subJudul} - ${info.instansi}`,
      docNumber: info.nomorDokumen,
      periodLabel: `${localizedMonth} ${info.periodeTahun}`,
      standardRef: getRuntimeAcuanRegulasi(),
      kopNamaDivisi: getRuntimeKopNamaDivisi(),
      preparedBy: info.dibuatOleh,
      printedAtWib: info.tanggalPenerbitan,
      classification: formatCorporateClassification(lang)
    },
    lang
  );

  // Executive KPI Summary
  const strikeCount = draft.wildlifeStrikePeriodeBerjalan.daftarStrike.length;
  const strikeDamage = draft.wildlifeStrikePeriodeBerjalan.daftarStrike.filter(
    (s) => s.kerusakanPesawat === 'Yes'
  ).length;
  const occCount = draft.laporanKejadianBahayaSatwaLiar.daftarOccurrence.length;

  y = drawKpiCardsRow(doc, y, [
    {
      title: translateStatic(lang, 'corporatePdf.monthlyPopTitle'),
      value: translateStatic(lang, 'corporatePdf.bab4CountUnit', {
        count: formatIdNumber(draft.populasiSatwaLiar.totalPopulasiBulanan, 0, lang)
      }),
      subtitle: translateStatic(lang, 'corporatePdf.monthlyPopSub', {
        count: draft.populasiSatwaLiar.populasiBulanan.length
      }),
      accent: CORP.sky
    },
    {
      title: translateStatic(lang, 'corporatePdf.monthlyStrikeTitle'),
      value: translateStatic(lang, 'corporatePdf.monthlyStrikeVal', {
        count: formatIdNumber(strikeCount, 0, lang)
      }),
      subtitle: translateStatic(lang, 'corporatePdf.monthlyStrikeSub', {
        count: strikeDamage
      }),
      accent: CORP.rose
    },
    {
      title: translateStatic(lang, 'corporatePdf.monthlyOccTitle'),
      value: translateStatic(lang, 'corporatePdf.monthlyOccVal', {
        count: formatIdNumber(occCount, 0, lang)
      }),
      subtitle: translateStatic(lang, 'corporatePdf.monthlyOccSub', {
        count: draft.logWildlifeHazardDaily.daftarLogHarian.length
      }),
      accent: CORP.gold
    },
    {
      title: translateStatic(lang, 'corporatePdf.monthlyHabitatTitle'),
      value: `${formatIdNumber(draft.monitoringPengelolaanHabitat.totalLuasHektar, 1, lang)} Ha`,
      subtitle: translateStatic(lang, 'corporatePdf.monthlyHabitatSub', {
        count: formatIdNumber(draft.dataLethalBulanBerjalan.totalPelumpuhanHewan, 0, lang)
      }),
      accent: CORP.emerald
    }
  ]);

  // BAB 1: DATA BANDAR UDARA
  const ap = draft.dataBandarUdara;
  y = drawCorporateSectionHeading(doc, y, translateStatic(lang, 'corporatePdf.bab1Title'));
  const colParam = toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1ColParam'));
  const colSpec = toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1ColSpec'));
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[colParam, colSpec, colParam, colSpec]],
    body: [
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Name')),
        toAsciiPdfSafe(ap.namaBandara),
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Operator')),
        toAsciiPdfSafe(ap.penyelenggara)
      ],
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Loc')),
        toAsciiPdfSafe(ap.lokasi),
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Arp')),
        `${toAsciiPdfSafe(ap.koordinatARP.latitude)}, ${toAsciiPdfSafe(ap.koordinatARP.longitude)}`
      ],
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Ref')),
        toAsciiPdfSafe(ap.kodeReferensiBandarUdara),
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Arff')),
        toAsciiPdfSafe(ap.kategoriPKPPK)
      ],
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Critical')),
        toAsciiPdfSafe(ap.tipePesawatUdaraTerkritis),
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Hours')),
        toAsciiPdfSafe(ap.jamOperasi)
      ],
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Cert')),
        toAsciiPdfSafe(ap.nomorSertifikatBandarUdara),
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Use')),
        toAsciiPdfSafe(ap.statusPenggunaan)
      ]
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
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1Rw')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1RwDim')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1RwPcr')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab1RwSurf'))
    ]],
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
    translateStatic(lang, 'corporatePdf.bab2Title', {
      count: draft.dataPersonel.rangkumanKondisiSDM.totalKekuatan
    })
  );
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColNo')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColName')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColNip')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColGrade')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColPosition')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColStatus'))
    ]],
    body: draft.dataPersonel.daftarPersonel.map((p) => [
      String(p.no),
      toAsciiPdfSafe(p.namaPersonel),
      toAsciiPdfSafe(p.nip),
      String(p.grade),
      toAsciiPdfSafe(p.jabatan),
      toAsciiPdfSafe(p.keterangan)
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
      [
        toAsciiPdfSafe(
          translateStatic(lang, 'corporatePdf.bab2SdmHeader', {
            organic: sdm.totalOrganik,
            outsourced: sdm.totalPerbantuan,
            ratio: sdm.rasioPerbantuanPersen
          })
        )
      ],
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
  y = drawCorporateSectionHeading(doc, y, translateStatic(lang, 'corporatePdf.bab3Title'));
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColNo')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab3ColItem')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab3ColQty')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab3ColUnit')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab3ColSpec')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab3ColCond'))
    ]],
    body: draft.dataInventarisPeralatan.daftarPeralatan.map((eq) => [
      String(eq.no),
      toAsciiPdfSafe(eq.namaBarang),
      String(eq.jumlah),
      toAsciiPdfSafe(eq.satuan),
      toAsciiPdfSafe(eq.merkJenis),
      toAsciiPdfSafe(getDomainLabel('checkItemStatus', eq.keteranganKondisi, lang) || eq.keteranganKondisi)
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
  y = drawCorporateSectionHeading(doc, y, translateStatic(lang, 'corporatePdf.bab4Title'));

  const topPop = draft.populasiSatwaLiar.populasiBulanan.slice(0, 10);
  if (topPop.length > 0) {
    y = drawGroupedBarChartVector(doc, y, {
      title: translateStatic(lang, 'corporatePdf.bab4ChartTitle', {
        month: localizedMonth,
        year: info.periodeTahun
      }),
      subtitle: translateStatic(lang, 'corporatePdf.bab4ChartSub', {
        total: formatIdNumber(draft.populasiSatwaLiar.totalPopulasiBulanan, 0, lang)
      }),
      categories: topPop.map((p) =>
        p.jenisSatwa.length > 10 ? p.jenisSatwa.slice(0, 9) : p.jenisSatwa
      ),
      unitLabel: translateStatic(lang, 'corporatePdf.unitIndividuals'),
      heightMm: 42,
      lang,
      series: [
        {
          label: translateStatic(lang, 'corporatePdf.bab4SeriesLabel'),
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
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab4ColSpecies')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab4ColTotalMonth')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab4ColRiskCat'))
    ]],
    body: [
      ...draft.populasiSatwaLiar.populasiBulanan.map((p) => [
        toAsciiPdfSafe(p.jenisSatwa),
        toAsciiPdfSafe(
          translateStatic(lang, 'corporatePdf.bab4CountUnit', {
            count: formatIdNumber(p.total, 0, lang)
          })
        ),
        toAsciiPdfSafe(p.kategoriRisiko || 'LOW RISK')
      ]),
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab4TotalRow')),
        toAsciiPdfSafe(
          translateStatic(lang, 'corporatePdf.bab4CountUnit', {
            count: formatIdNumber(draft.populasiSatwaLiar.totalPopulasiBulanan, 0, lang)
          })
        ),
        '-'
      ]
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
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab4SmsAspect')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab4SmsDesc'))
    ]],
    body: [
      [
        toAsciiPdfSafe(
          translateStatic(lang, 'corporatePdf.bab4Compare3Mo', {
            period: draft.populasiSatwaLiar.perbandinganTigaBulanTerakhir.periode
          })
        ),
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
  y = drawCorporateSectionHeading(doc, y, translateStatic(lang, 'corporatePdf.bab5Title'));
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab5ColZone')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab5ColLabel')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab5ColArea')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab5ColSpecies'))
    ]],
    body: draft.zonaMappingWildlife.map((z) => [
      toAsciiPdfSafe(formatZoneDisplayName(z.zona, lang)),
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
    translateStatic(lang, 'corporatePdf.bab6Title', {
      count: draft.logWildlifeHazardDaily.daftarLogHarian.length
    })
  );
  const dailyRows = draft.logWildlifeHazardDaily.daftarLogHarian.slice(0, 31).map((day) => {
    const totalFindings = day.sesiInspeksi.reduce(
      (sum, ses) => sum + ses.temuanSatwa.reduce((s2, f) => s2 + f.jumlah, 0),
      0
    );
    const sessionsTxt = day.sesiInspeksi.map((s) => s.namaSesi.replace('Inspeksi ', '')).join(', ');
    return [
      toAsciiPdfSafe(day.tanggalFormatted),
      toAsciiPdfSafe(
        translateStatic(lang, 'corporatePdf.bab6Sessions', {
          count: day.sesiInspeksi.length,
          list: sessionsTxt
        })
      ),
      toAsciiPdfSafe(
        translateStatic(lang, 'corporatePdf.bab4CountUnit', {
          count: formatIdNumber(totalFindings, 0, lang)
        })
      ),
      day.sesiInspeksi.every((s) => s.status === 'Closed')
        ? toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6StatusClosed'))
        : toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6StatusOpen'))
    ];
  });

  if (dailyRows.length > 0) {
    autoTable(doc, {
      startY: y,
      margin: TABLE_MARGIN,
      theme: 'grid',
      head: [[
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6ColDate')),
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6ColSessions')),
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6ColFindings')),
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColStatus'))
      ]],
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
      [toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6SummaryGen')), toAsciiPdfSafe(dAnalisa.ringkasanUmum)],
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6PatternAM')),
        `${toAsciiPdfSafe(dAnalisa.polaPeriodePagi)} ${toAsciiPdfSafe(dAnalisa.polaPeriodeSiang)}`
      ],
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6PatternPM')),
        `${toAsciiPdfSafe(dAnalisa.polaPeriodeSore)} ${toAsciiPdfSafe(dAnalisa.polaPeriodeMalam)}`
      ],
      [toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab6Effectiveness')), toAsciiPdfSafe(dAnalisa.efektivitasInspeksi)]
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
  y = drawCorporateSectionHeading(doc, y, translateStatic(lang, 'corporatePdf.bab78Title'));
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColNo')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab78ColSpecies')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab78ColQty')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab78ColLocation')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab78ColPct'))
    ]],
    body:
      draft.dataLethalBulanBerjalan.rekapitulasiSpesies.length > 0
        ? draft.dataLethalBulanBerjalan.rekapitulasiSpesies.map((item) => [
            String(item.no),
            toAsciiPdfSafe(item.jenisSatwaLiar),
            formatIdNumber(item.jumlahIndividuDilumpuhkan, 0, lang),
            toAsciiPdfSafe(item.lokasiTindakan),
            `${fmtPct(item.persentaseDariTotal, 1, false, lang)}`
          ])
        : [['-', toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab78Empty')), '0', '-', fmtPct(0, 1, false, lang)]],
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
    translateStatic(lang, 'corporatePdf.bab9Title', {
      month: localizedMonth.toUpperCase(),
      year: info.periodeTahun
    }),
    CORP.rose
  );
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9ColDocNo')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9ColDateTime')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9ColAirline')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9ColPhase')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9ColSpecies')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9ColDamage'))
    ]],
    body:
      draft.wildlifeStrikePeriodeBerjalan.daftarStrike.length > 0
        ? draft.wildlifeStrikePeriodeBerjalan.daftarStrike.map((s) => [
            toAsciiPdfSafe(s.nomorLaporan),
            `${toAsciiPdfSafe(s.tanggalFormatted)}\n${toAsciiPdfSafe(s.strikeTime)}`,
            `${toAsciiPdfSafe(s.maskapaiDanRegistrasi)} (${toAsciiPdfSafe(s.aircraftType)})`,
            `${toAsciiPdfSafe(s.runwayInUse)} / ${toAsciiPdfSafe(s.strikePhase)}`,
            toAsciiPdfSafe(s.jenisSatwa),
            s.kerusakanPesawat === 'Yes'
              ? toAsciiPdfSafe(translateStatic(lang, 'common.yes'))
              : s.kerusakanPesawat === 'No'
              ? toAsciiPdfSafe(translateStatic(lang, 'common.no'))
              : toAsciiPdfSafe(s.kerusakanPesawat)
          ])
        : [['-', toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9Empty')), '-', '-', '-', '-']],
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
      toAsciiPdfSafe(
        translateStatic(lang, 'corporatePdf.bab9MomTrend', {
          pct: draft.wildlifeStrikePeriodeBerjalan.analisisTrenMoM.persentasePerubahan
        })
      ),
      toAsciiPdfSafe(draft.wildlifeStrikePeriodeBerjalan.analisisTrenMoM.narasi)
    ]],
    styles: { fontSize: 6.9, cellPadding: 2.0, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2 },
    columnStyles: { 0: { fontStyle: 'bold', fillColor: CORP.surface, cellWidth: 52 }, 1: { cellWidth: 'auto' } }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 18) + 5;

  // BAB 10: OCCURRENCE (WHR)
  y = drawCorporateSectionHeading(doc, y, translateStatic(lang, 'corporatePdf.bab10Title'), CORP.gold);
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9ColDocNo')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab9ColDateTime')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab10ColSource')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab10ColHazardQty')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab10ColLoc')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab10ColActionResult'))
    ]],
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
        : [['-', toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab10Empty')), '-', '-', '-', '-']],
    styles: { fontSize: 6.8, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: CORP.navy, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 25) + 5;

  // BAB 11: PENGELOLAAN HABITAT
  y = drawCorporateSectionHeading(doc, y, translateStatic(lang, 'corporatePdf.bab11Title'), CORP.emerald);
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab11ColActNo')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab11ColDate')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab11ColArea')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab11ColSize')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab11ColDesc'))
    ]],
    body:
      draft.monitoringPengelolaanHabitat.daftarKegiatan.length > 0
        ? draft.monitoringPengelolaanHabitat.daftarKegiatan.map((h) => [
            toAsciiPdfSafe(h.nomorKegiatan),
            toAsciiPdfSafe(h.tanggalFormatted),
            toAsciiPdfSafe(h.lokasi),
            toAsciiPdfSafe(h.luasJumlah),
            toAsciiPdfSafe(h.dokumentasiDeskripsi)
          ])
        : [['-', '-', toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab11Empty')), '0 Ha', '-']],
    styles: { fontSize: 6.8, cellPadding: 1.8, textColor: CORP.slateText, lineColor: CORP.border, lineWidth: 0.2, overflow: 'linebreak' },
    headStyles: { fillColor: CORP.emerald, textColor: CORP.white, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: CORP.surface }
  });
  // @ts-expect-error populated by jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 25) + 5;

  // BAB 12: KESIMPULAN TREN & EVALUASI STRATEGIS
  y = drawCorporateSectionHeading(doc, y, translateStatic(lang, 'corporatePdf.bab12Title'));
  const c = draft.kesimpulanTrendBulanBerjalan;
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab12ColAspect')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab12ColAnalysis'))
    ]],
    body: [
      [toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab12PointA')), toAsciiPdfSafe(c.poinA_dinamikaPopulasiDanMigrasi)],
      [toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab12PointB')), toAsciiPdfSafe(c.poinB_dampakKondisiCuaca)],
      [
        toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab12PointC')),
        `${toAsciiPdfSafe(c.poinC_efektivitasMitigasiOperasional.narasiPembuka)} ${toAsciiPdfSafe(
          c.poinC_efektivitasMitigasiOperasional.evaluasiMoM
        )}`
      ],
      [toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab12PointD')), toAsciiPdfSafe(c.poinD_optimalisasiSdmDanInventaris)],
      [toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab12PointE')), toAsciiPdfSafe(c.poinE_evaluasiStrategis)]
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
    leftRole: translateStatic(lang, 'corporatePdf.monthlyKnowApprove'),
    leftTitle: toAsciiPdfSafe(sig.pejabatDivisionHead.jabatan),
    leftName: toAsciiPdfSafe(sig.pejabatDivisionHead.nama),
    leftNip: sig.pejabatDivisionHead.nip,
    rightRole: translateStatic(lang, 'corporatePdf.monthlyInspectPrepare'),
    rightTitle: toAsciiPdfSafe(sig.pejabatDepartmentHead.jabatan),
    rightName: toAsciiPdfSafe(sig.pejabatDepartmentHead.nama),
    rightNip: sig.pejabatDepartmentHead.nip
  });

  finalizeCorporatePages(
    doc,
    translateStatic(lang, 'corporatePdf.monthlyRunningTitle', {
      month: localizedMonth.toUpperCase(),
      year: info.periodeTahun
    }),
    info.nomorDokumen,
    lang
  );

  const fileName = buildCorporatePdfFilename(
    'Laporan_Bulanan_WHMS_12_Bab',
    `${info.periodeBulan}_${info.periodeTahun}`
  );
  return { doc, fileName };
}

export function exportMonthlyDraftCorporatePDF(
  draft: MonthlyReportDraftJSON,
  lang: AppLanguage = 'id'
): string {
  const { doc, fileName } = buildMonthlyDraftCorporatePdfDocument(draft, lang);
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

export function buildArchiveStatsCorporatePdfDocument(params: {
  yearFilter: string;
  buckets: ArchiveChartBucket[];
  documents: MonthlyReportDocument[];
  lang?: AppLanguage;
}): { doc: jsPDF; fileName: string } {
  const lang: AppLanguage = params.lang ?? 'id';
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const yearLabel =
    params.yearFilter === 'all'
      ? translateStatic(lang, 'corporatePdf.archiveAllYears')
      : translateStatic(lang, 'corporatePdf.archiveYearLabel', { year: params.yearFilter });
  const docNumber = `WHU-CORP-ARSIP/${params.yearFilter === 'all' ? 'ALL' : params.yearFilter}/CGK`;

  let y = drawCorporateLetterhead(
    doc,
    {
      reportTitle: translateStatic(lang, 'corporatePdf.archiveTitle'),
      reportSubtitle: translateStatic(lang, 'corporatePdf.archiveSubtitle'),
      docNumber,
      periodLabel: yearLabel,
      standardRef: getRuntimeAcuanRegulasi(),
      kopNamaDivisi: getRuntimeKopNamaDivisi(),
      preparedBy: translateStatic(lang, 'corporatePdf.archivePreparedBy'),
      classification: formatCorporateClassification(lang)
    },
    lang
  );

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

  const ekorUnit = translateStatic(lang, 'corporatePdf.unitIndividuals').toLowerCase();

  y = drawKpiCardsRow(doc, y, [
    {
      title: translateStatic(lang, 'corporatePdf.archiveKpiDocs'),
      value: formatIdNumber(params.documents.length, 0, lang),
      subtitle: translateStatic(lang, 'corporatePdf.archiveKpiDocsSub'),
      accent: CORP.navy
    },
    {
      title: translateStatic(lang, 'corporatePdf.archiveKpiStrikes'),
      value: formatIdNumber(totals.strikes, 0, lang),
      subtitle: translateStatic(lang, 'corporatePdf.archiveKpiStrikesSub', {
        count: formatIdNumber(totals.damage, 0, lang)
      }),
      accent: CORP.rose
    },
    {
      title: translateStatic(lang, 'corporatePdf.archiveKpiOcc'),
      value: formatIdNumber(totals.occ, 0, lang),
      subtitle: translateStatic(lang, 'corporatePdf.archiveKpiOccSub'),
      accent: CORP.gold
    },
    {
      title: translateStatic(lang, 'corporatePdf.archiveKpiPopPatrol'),
      value: `${formatIdNumber(totals.satwa, 0, lang)} ${ekorUnit}`,
      subtitle: translateStatic(lang, 'corporatePdf.archiveKpiPopPatrolSub', {
        count: formatIdNumber(totals.patrol, 0, lang)
      }),
      accent: CORP.sky
    }
  ]);

  y = drawCorporateSectionHeading(
    doc,
    y,
    translateStatic(lang, 'corporatePdf.archiveSec1', { year: yearLabel.toUpperCase() })
  );
  y = drawGroupedBarChartVector(doc, y, {
    title: translateStatic(lang, 'corporatePdf.archiveChartTitle', { year: yearLabel }),
    categories: params.buckets.map((b) => formatMonthName(b.monthIndex, lang, true)),
    unitLabel: translateStatic(lang, 'corporatePdf.unitCases'),
    heightMm: 46,
    lang,
    series: [
      {
        label: translateStatic(lang, 'corporatePdf.colTotalStrike').replace(/\n/g, ' '),
        color: CORP.sky,
        values: params.buckets.map((b) => b.totalStrike)
      },
      {
        label: translateStatic(lang, 'corporatePdf.colWithDmg').replace(/\n/g, ' '),
        color: CORP.rose,
        values: params.buckets.map((b) => b.strikeWithDamage)
      },
      {
        label: 'Occurrence (WHR)',
        color: CORP.gold,
        values: params.buckets.map((b) => b.totalOccurrence)
      }
    ]
  });

  y = drawCorporateSectionHeading(
    doc,
    y,
    translateStatic(lang, 'corporatePdf.archiveSec2', { count: params.documents.length })
  );
  autoTable(doc, {
    startY: y,
    margin: TABLE_MARGIN,
    theme: 'grid',
    head: [[
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColNo')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.archiveColTitle')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.archiveColPeriod')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.archiveColFormat')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.archiveColMetrics')),
      toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.bab2ColStatus'))
    ]],
    body:
      params.documents.length > 0
        ? params.documents.map((d, idx) => [
            String(idx + 1),
            toAsciiPdfSafe(d.title),
            `${toAsciiPdfSafe(formatMonthName(d.periodeBulan, lang) || d.periodeBulan)} ${d.periodeTahun}`,
            d.fileType.toUpperCase(),
            `${d.totalStrikeBulanIni || 0} / ${d.totalOccurrenceBulanIni || 0} / ${formatIdNumber(d.totalSatwaBulanIni || 0, 0, lang)}`,
            toAsciiPdfSafe(getDomainLabel('monthlyDocStatus', d.statusVerifikasi, lang))
          ])
        : [['-', toAsciiPdfSafe(translateStatic(lang, 'corporatePdf.archiveEmptyRow')), '-', '-', '-', '-']],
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

  finalizeCorporatePages(
    doc,
    translateStatic(lang, 'corporatePdf.archiveRunningTitle', { year: yearLabel }),
    docNumber,
    lang
  );
  const fileName = buildCorporatePdfFilename('Rekap_Arsip_Laporan_WHU', params.yearFilter);
  return { doc, fileName };
}

export function exportArchiveStatsCorporatePDF(params: {
  yearFilter: string;
  buckets: ArchiveChartBucket[];
  documents: MonthlyReportDocument[];
  lang?: AppLanguage;
}): string {
  const { doc, fileName } = buildArchiveStatsCorporatePdfDocument(params);
  doc.save(fileName);
  return fileName;
}
